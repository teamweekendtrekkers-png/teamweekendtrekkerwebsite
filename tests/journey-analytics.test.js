const test=require('node:test');const assert=require('node:assert/strict');const {source,clean,createTracker}=require('../js/journey-analytics');
function fixture(privacy=false){let n=0,calls=[],stored=new Map();const env={storage:{getItem:k=>stored.get(k)||null,setItem:(k,v)=>stored.set(k,v),removeItem:k=>stored.delete(k)},referrer:'https://www.instagram.com/',location:'https://www.teamweekendtrekkers.com/?email=secret@example.com',width:390,privacySignal:privacy,now:()=>1000,randomUUID:()=> '00000000-0000-4000-8000-'+String(++n).padStart(12,'0'),schedule:()=>1,cancel:()=>{},send:async body=>calls.push(body)};return {t:createTracker(env),calls,stored,env};}
test('consent gates network and session storage; withdraw clears queued events',async()=>{const {t,calls,stored}=fixture();t.track('trip_view','theyyam');await t.flush();assert.equal(calls.length,0);assert.equal(stored.size,0);t.consent(true);t.track('trip_view','theyyam');t.track('trip_view','theyyam');await t.flush();assert.equal(calls[0].p_events.length,2);assert.equal(calls[0].p_source,'instagram');assert.equal(calls[0].p_device,'mobile');assert(!JSON.stringify(calls).includes('secret'));t.track('payment_shown','theyyam');t.consent(false);await t.flush();assert.equal(calls.length,1);assert.equal(stored.size,0);});
test('browser privacy signals prevent tracking even after allow',async()=>{const {t,calls,stored}=fixture(true);t.consent(true);t.track('payment_submitted','theyyam');await t.flush();assert.equal(calls.length,0);assert.equal(stored.size,0);});
test('events and error codes are allowlisted and no free text travels',()=>{assert.equal(clean('phone','secret'),null);assert.deepEqual(clean('checkout_error','../private','customer@example.com'),{name:'checkout_error',trip:null,error:null});assert.equal(clean('payment_submitted','kannur-theyyam').trip,'kannur-theyyam');assert.equal(clean('payment_submitted','trip_1792519339566').trip,'trip_1792519339566');});
test('source classification uses bounded categories, not full URLs or campaigns',()=>{assert.equal(source('https://google.com/search?q=private','https://site.test'),'google');assert.equal(source('https://site.test/private','https://site.test'),'direct');assert.equal(source('','https://site.test?utm_source=unrecognised-person'),'campaign');assert.equal(source('','https://site.test?utm_source=whatsapp'),'whatsapp');});
test('storage failure never blocks tracking and 24-hour sessions rotate',async()=>{const {env}=fixture();let count=0;env.storage={getItem:()=>{throw Error();},setItem:()=>{throw Error();},removeItem:()=>{throw Error();}};env.send=async()=>count++;const t=createTracker(env);t.consent(true);await t.flush();assert.equal(count,1);t.consent(false);const f=fixture();f.stored.set('twt-journey-session',JSON.stringify({id:'00000000-0000-4000-8000-111111111111',created:-86400000}));f.t.consent(true);await f.t.flush();assert.notEqual(f.calls[0].p_session,'00000000-0000-4000-8000-111111111111');});

test('fast checkout replays same-trip steps with deduplicatable IDs',async()=>{
 const {t,env,calls}=fixture();
 t.consent(true);
 t.track('trip_view','another-trip');
 t.track('trip_view','theyyam');
 t.track('date_selected','theyyam');
 const checkout=createTracker(env);
 checkout.consent(true);
 checkout.replayTrip('theyyam');
 checkout.track('checkout_open','theyyam');
 await checkout.flush();
 await t.flush();
 const path=calls[0].p_events.slice(1);
 assert.deepEqual(path.map(event=>event.name),['trip_view','date_selected','checkout_open']);
 assert.deepEqual(path.slice(0,2),calls[1].p_events.filter(event=>event.trip==='theyyam'));
 const direct=createTracker(env);
 direct.consent(true);
 direct.replayTrip('direct-entry');
 direct.track('checkout_open','direct-entry');
 await direct.flush();
 assert.deepEqual(calls[2].p_events.map(event=>event.name),['site_visit','checkout_open']);
});

test('device metadata uses bounded categories and layout widths',()=>{
 const {deviceCategories}=require('../js/journey-analytics');
 const device=deviceCategories({userAgent:'Android 14; example-model Chrome/123'},389);
 assert.deepEqual(device,{p_platform:'android',p_browser:'chrome',p_width_band:'360-389'});
 assert.equal(deviceCategories({platform:'MacIntel',userAgent:'Safari/123',maxTouchPoints:5},768).p_platform,'ios');
 assert.equal(deviceCategories({},0).p_width_band,'unknown');
});
