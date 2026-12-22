/* Anonymous session journey analytics. No contact fields, UTRs, URLs or free text. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else {
 const d=root.document;
 // Deferred scripts run in the interactive state, before trip dates have been populated.
 if(d.readyState==='loading'||(d.readyState==='interactive'&&d.getElementById('tripTitle')&&!root.performance?.getEntriesByType?.('navigation')?.[0]?.domContentLoadedEventEnd)){
  d.addEventListener('DOMContentLoaded',()=>api.install(root),{once:true});
  root.addEventListener('load',()=>api.install(root),{once:true});
 }else api.install(root);
}})(typeof window==='undefined'?null:window,function(){
'use strict';
const galleryEvents=new Set(['home_classic','home_explorer','home_banner','home_stories','home_trips','home_two','home_three','home_long','home_special','home_categories','home_videos','home_batches','home_search','home_half','home_end','home_card','layout_classic','layout_cinematic','film_play','film_pause','film_25','film_50','film_75','film_complete','film_fullscreen']);
const intentEvents=new Set([...galleryEvents,'form_started','pickup_selected','companion_started','companion_complete','contact_error','age_error','pickup_error','companion_error','coupon_failed','form_under_1m','form_1_3m','form_over_3m','upi_opened','payment_return','payment_left',...["active_15s","active_60s","active_180s","depth_50","depth_90","visit_new","visit_return","load_fast","load_medium","load_slow","price_under5k","price_5to10k","price_10kplus"],'link_recovered','link_unmatched','dates_opened','checkout_clicked','whatsapp_clicked','brochure_opened','brochure_download_clicked','brochure_share_clicked','brochure_share_handoff','itinerary_opened','pickup_opened','inclusions_opened']);
const events=new Set([...intentEvents,'site_visit','trip_view','date_selected','checkout_open','payment_shown','payment_submitted','booking_requested','upi_copied','qr_downloaded','checkout_error','search_no_results','trip_no_departure','departure_searched','departure_selected','departure_checkout']);
const errors=new Set(['date_unavailable','payment_unavailable','checkout_unavailable','booking_submit_failed','qr_failed','pickup_missing','invalid_traveller_details']);
const extendedEvent = event => ['search_no_results','trip_no_departure','departure_searched','departure_selected','departure_checkout'].includes(event.name) || ['pickup_missing','invalid_traveller_details'].includes(event.error);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function source(referrer,location){
 let url;try{url=new URL(location);}catch{return 'direct';}
 const tag=(url.searchParams.get('utm_source')||'').toLowerCase();
 const classify=value=>/instagram|(^|\.)ig($|\.)/.test(value)?'instagram':/google/.test(value)?'google':/whatsapp|wa\.me/.test(value)?'whatsapp':/facebook|fb\./.test(value)?'facebook':null;
 if(tag)return classify(tag)||'campaign';
 try{const ref=new URL(referrer);if(ref.hostname===url.hostname)return 'direct';return classify(ref.hostname)||'referral';}catch{return 'direct';}
}
function deviceCategories(navigator,width){
 const ua=navigator.userAgent||'';
 const platformText=navigator.userAgentData?.platform||navigator.platform||ua;
 const platform=/Android/i.test(ua+' '+platformText)?'android':
  /iPhone|iPad|iPod/i.test(ua+' '+platformText)||(/Mac/i.test(platformText)&&navigator.maxTouchPoints>1)?'ios':
  /Windows|Win32/i.test(platformText)?'windows':/Mac/i.test(platformText)?'macos':platformText?'other':'unknown';
 const browser=/Edg|EdgiOS|EdgA/i.test(ua)?'edge':/FxiOS|Firefox/i.test(ua)?'firefox':
  /CriOS|Chrome/i.test(ua)?'chrome':/Safari/i.test(ua)?'safari':ua?'other':'unknown';
 const widthBand=!(width>0)?'unknown':width<360?'under360':width<390?'360-389':
  width<430?'390-429':width<768?'430-767':width<960?'768-959':'960plus';
 return {p_platform:platform,p_browser:browser,p_width_band:widthBand};
}
function clean(name,trip,error){
 if(!events.has(name))return null;
 const event={name,trip:typeof trip==='string'&&/^[a-z0-9][a-z0-9_-]{0,99}$/.test(trip)?trip:null,error:name==='checkout_error'&&errors.has(error)?error:null};
 if(['departure_searched','departure_selected','departure_checkout'].includes(name)){
  if(typeof error!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(error))return null;
  const time=new Date(error);if(!Number.isFinite(+time)||time.toISOString().slice(0,10)!==error)return null;
  event.day=error;
 }
 return event;
}
function createTracker(env){
 let enabled=false,session=null,queue=[],seen=new Set(),timer=null,stopped=false;
 const read=(key)=>{try{return env.storage.getItem(key);}catch{return null;}};
 const write=(key,value)=>{try{env.storage.setItem(key,value);}catch{}};
 const handoffKey='twt-journey-handoff';
 function handoff(){
  try{
   const saved=JSON.parse(read(handoffKey));
   return saved?.session===session&&Array.isArray(saved.events)
    ?saved.events.slice(-20).filter(event=>event&&uuid.test(event.id)&&
      ['trip_view','date_selected'].includes(event.name)&&clean(event.name,event.trip)?.trip)
    :[];
  }catch{return [];}
 }
 // Replay the same event IDs in the checkout batch. If the trip page already
 // sent them, the server deduplicates them. Direct checkout has no handoff.
 function replayTrip(trip){
  for(const event of handoff()){
   if(event.trip!==trip)continue;
   const key=JSON.stringify(clean(event.name,event.trip));
   if(seen.has(key))continue;
   seen.add(key);
   const replayed={...clean(event.name,event.trip),id:event.id};
   if(event.name==='trip_view'&&['bookable','unavailable'].includes(event.availability))replayed.availability=event.availability;
   queue.push(replayed);
  }
 }
 let channel='direct';
 async function flush(){
  if(timer)env.cancel(timer);
  timer=null;if(!enabled||!queue.length||stopped)return;
  const batch=queue.splice(0,20), activeSession=session;
  const payload={p_session:activeSession,p_source:channel,p_device:env.width<768?'mobile':env.width<1100?'tablet':'desktop'};
  // Keep existing events working when the server predates the expanded report.
  for(const expanded of [false,true,'gallery']){
   const events=batch.filter(event=>(galleryEvents.has(event.name)?'gallery':extendedEvent(event))===expanded);
   if(events.length&&enabled&&session===activeSession){try{await env.send({...payload,p_events:events});}catch{/* Analytics never blocks booking. */}}
  }
  if(queue.length&&enabled&&!timer)timer=env.schedule(flush,1000);
 }
 function track(name,trip,error,availability){if(!enabled||stopped)return;const event=clean(name,trip,error);if(!event)return;const key=JSON.stringify(event);if(seen.has(key))return;seen.add(key);if(seen.size>200)return;const recorded={...event,id:env.randomUUID()};if(name==='trip_view'&&['bookable','unavailable'].includes(availability))recorded.availability=availability;queue.push(recorded);if(event.trip&&['trip_view','date_selected'].includes(event.name))write(handoffKey,JSON.stringify({session,events:[...handoff(),recorded].slice(-20)}));if(!timer)timer=env.schedule(flush,1000);}
 function consent(value){enabled=value===true&&!env.privacySignal;stopped=!enabled;if(!enabled){queue=[];if(timer)env.cancel(timer);timer=null;session=null;seen.clear();try{env.storage.removeItem('twt-journey-session');env.storage.removeItem('twt-journey-source');env.storage.removeItem(handoffKey);}catch{}return;}channel=read('twt-journey-source');if(!['direct','google','instagram','whatsapp','facebook','referral','campaign'].includes(channel)){channel=source(env.referrer,env.location);write('twt-journey-source',channel);}let saved=read('twt-journey-session');let data;try{data=JSON.parse(saved);}catch{}if(data&&uuid.test(data.id)&&env.now()-data.created<86400000&&env.now()>=data.created)session=data.id;else{channel=source(env.referrer,env.location);write('twt-journey-source',channel);session=env.randomUUID();write('twt-journey-session',JSON.stringify({id:session,created:env.now()}));}track('site_visit');}
 return {track,consent,flush,replayTrip,get enabled(){return enabled;}};
}
function install(w){if(!w||w.TwtJourney||new URLSearchParams(w.location?.search).has('homePreview'))return;const d=w.document;const blocked=w.navigator.globalPrivacyControl===true||w.navigator.doNotTrack==='1';let config=fetch('/js/booking-config.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error();return r.json();});config.catch(()=>{});
 const tracker=createTracker({storage:w.sessionStorage,referrer:d.referrer,location:w.location.href,width:w.innerWidth,privacySignal:blocked,now:()=>Date.now(),randomUUID:()=>w.crypto.randomUUID(),schedule:(fn,ms)=>w.setTimeout(fn,ms),cancel:id=>w.clearTimeout(id),send:async body=>{
  config=config||fetch('/js/booking-config.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error();return r.json();});const c=await config;
  if(c.enabled!==true||c.endpoint!=='https://vdxunrhcahgkwtzvjjdj.supabase.co/functions/v1/booking-request'||typeof c.anonKey!=='string')return;
  const endpoint='https://vdxunrhcahgkwtzvjjdj.supabase.co/rest/v1/rpc/twt_track_journey';
  const post=(url,payload)=>fetch(url,{method:'POST',headers:{apikey:c.anonKey,'Content-Type':'application/json'},body:JSON.stringify(payload),keepalive:true,signal:AbortSignal.timeout(8000)});
  const response=await post(endpoint+'_v2',{...body,...deviceCategories(w.navigator,w.innerWidth)});
  if(response.status===404){
   const oldEvents=body.p_events.filter(event=>!intentEvents.has(event.name))
    .map(({availability,...event})=>event);
   if(oldEvents.length)await post(endpoint,{...body,p_events:oldEvents});
  }
 }});
 w.TwtJourney=tracker;
 const trip=()=>{try{return typeof w.getTripFromURL==='function'?w.getTripFromURL():w.currentTrip?.id||null;}catch{return null;}};
 let saved=null;try{saved=w.localStorage.getItem('twt-analytics-consent');}catch{}
 function trackDeparture(name,id,label){
  const day=w.TripDateUtils?.parseTripDateRange(label)?.startKey;
  if(id&&day)tracker.track(name,id,day);
 }
 function observeState(){if(!tracker.enabled)return;const id=trip(),checkout=d.getElementById('checkoutForm');if(checkout){tracker.replayTrip(id);tracker.track('checkout_open',id);trackDeparture('departure_checkout',id,new URLSearchParams(w.location.search).get('date'));}else if(d.getElementById('tripTitle')){const dates=d.getElementById('dateSelect');const canBook=dates&&!dates.disabled&&[...dates.options].some(option=>option.value&&!option.disabled);if(d.body?.dataset?.layout)tracker.track('layout_'+d.body.dataset.layout,id);tracker.track('trip_view',id,null,dates?(canBook?'bookable':'unavailable'):undefined);if(dates?.value){tracker.track('date_selected',id);trackDeparture('departure_selected',id,dates.value);}if(dates&&!canBook)tracker.track('trip_no_departure',id);}
 const payment=d.getElementById('paymentSection');if(payment&&payment.getClientRects().length&&w.getComputedStyle(payment).display!=='none')tracker.track('payment_shown',id);
 const issue=d.getElementById('bookingIssue');if(issue&&!issue.hidden&&issue.textContent.trim())tracker.track('checkout_error',id,issue.dataset.analyticsCode || 'checkout_unavailable');
 }
 if(saved!=='no'&&!blocked){tracker.consent(true);observeState();}
 if(tracker.enabled && d.getElementById('tripTitle') && trip() && w.setInterval){
  const id=trip();
  let elapsed=0, last=Date.now();
  try {
   const key='twt-last-visit-day', today=new Date().toISOString().slice(0,10);
   const previous=w.localStorage.getItem(key);
   if(previous!==today)w.localStorage.setItem('twt-visit-kind',previous?'visit_return':'visit_new');
   w.localStorage.setItem(key,today);
   tracker.track(w.localStorage.getItem('twt-visit-kind'),id);
  }catch{}
  const timer=w.setInterval(()=>{
   const now=Date.now();
   if(!d.hidden && tracker.enabled)elapsed+=Math.min(1000,now-last);
   last=now;
   for(const seconds of [15,60,180])if(elapsed>=seconds*1000)tracker.track('active_'+seconds+'s',id);
   if(elapsed>=180000||!tracker.enabled)w.clearInterval(timer);
  },1000);
  w.addEventListener('scroll',()=>{
   const depth=(w.scrollY+w.innerHeight)/d.documentElement.scrollHeight;
   if(depth>=0.5)tracker.track('depth_50',id);
   if(depth>=0.9)tracker.track('depth_90',id);
  },{passive:true});
  const measure=()=>w.setTimeout(()=>{
   const ms=w.performance?.getEntriesByType('navigation')[0]?.loadEventEnd;
   if(ms>0)tracker.track(ms<2500?'load_fast':ms<5000?'load_medium':'load_slow',id);
   const price=Number(d.getElementById('currentPrice')?.textContent.replace(/[^0-9.]/g,''));
   if(price>0)tracker.track(price<5000?'price_under5k':price<10000?'price_5to10k':'price_10kplus',id);
  },0);
  if(d.readyState==='complete')measure();else w.addEventListener('load',measure,{once:true});
 }

 d.addEventListener('change',e=>{if(e.target.id==='dateSelect'&&e.target.value){tracker.track('date_selected',trip());trackDeparture('departure_selected',trip(),e.target.value);}});
 d.addEventListener('click',event=>{
  const target=event.target;
  if(!target.closest)return;
  const id=trip();
  if(target.closest('#bookNowBtn')&&d.getElementById('dateSelect')?.value)tracker.track('checkout_clicked',id);
  if(target.closest('#dateSelect,#heroDepartureChoices button,[href$="#bookingCard"]')&&!target.closest('#bookNowBtn'))tracker.track('dates_opened',id);
  if(id&&d.getElementById('tripTitle')){
   for(const [selector,name] of [
    ['a[href$="#tripItinerary"]','itinerary_opened'],
    ['a[href$="#tripPickup"]','pickup_opened'],
    ['a[href$="#tripIncludes"]','inclusions_opened']
   ])if(target.closest(selector))tracker.track(name,id);
  }
  if(target.closest('a[href^="https://wa.me/"],a[href^="https://api.whatsapp.com/"]'))tracker.track('whatsapp_clicked',id);
 },true);
 const form=d.getElementById('checkoutForm');
 if(form){
  let start,paid=false,away=false;
  const mark=name=>tracker.track(name,trip());
  form.addEventListener('input',event=>{
   if(!event.isTrusted)return;
   start??=Date.now();mark('form_started');
   if(/^traveller-(?!1-)\d+-/.test(event.target.id))mark('companion_started');
  });
  form.addEventListener('change',event=>{
   if(event.target.id.endsWith('-pickup')&&event.target.value)mark('pickup_selected');
  });
  form.addEventListener('checkout-invalid',event=>{
   const id=event.target.id;
   mark(id.endsWith('-pickup')?'pickup_error':id.endsWith('-age')?'age_error':/^traveller-(?!1-)\d+-/.test(id)?'companion_error':'contact_error');
  });
  d.addEventListener('coupon-rejected',()=>mark('coupon_failed'));
  d.addEventListener('traveller-form-valid',()=>{
   if(d.getElementById('traveller-2-name'))mark('companion_complete');
   if(start){const elapsed=Date.now()-start;mark(elapsed<60000?'form_under_1m':elapsed<180000?'form_1_3m':'form_over_3m');}
  });
  d.addEventListener('upi-launch',()=>mark('upi_opened'));
  d.addEventListener('twt:booking-accepted',()=>{paid=true;});
  d.addEventListener('visibilitychange',()=>{
   if(paid||d.getElementById('paymentSection')?.style.display!=='block')return;
   if(d.hidden){away=true;mark('payment_left');tracker.flush();}
   else if(away){away=false;mark('payment_return');}
  });
 }
 d.addEventListener('invalid',event=>{
  const field=event.target;if(!field.closest('#checkoutForm'))return;
  tracker.track('checkout_error',trip(),/^traveller-\d+-pickup$/.test(field.id)?'pickup_missing':'invalid_traveller_details');
 },true);
 d.addEventListener('twt:upi-copied',()=>tracker.track('upi_copied',trip()));
 d.addEventListener('click',e=>{if(e.target.closest('#downloadPaymentQr'))tracker.track('qr_downloaded',trip());});
 d.addEventListener('twt:booking-accepted',e=>tracker.track(e.detail?.payment===true?'payment_submitted':'booking_requested',trip()));
 d.addEventListener('twt:booking-error',()=>tracker.track('checkout_error',trip(),'booking_submit_failed'));
 d.getElementById('paymentQrImage')?.addEventListener('error',()=>tracker.track('checkout_error',trip(),'qr_failed'));
 const observed=d.getElementById('paymentSection');if(observed)new MutationObserver(observeState).observe(observed,{attributes:true,attributeFilter:['style','hidden']});
 const issue=d.getElementById('bookingIssue');if(issue)new MutationObserver(observeState).observe(issue,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden']});
 w.addEventListener('pagehide',()=>tracker.flush());
 w.addEventListener('storage',e=>{if(e.key==='twt-analytics-consent'){tracker.consent(e.newValue!=='no');if(tracker.enabled)observeState();}});
}
return {source,clean,createTracker,deviceCategories,install};
});
