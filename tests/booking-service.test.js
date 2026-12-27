'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {buildCatalog,validatePublicConfig}=require('../scripts/build-booking-catalog.cjs');
const path=require('node:path');
const core=import('../supabase/functions/booking-request/core.mjs');
const input=()=>({idempotency_key:crypto.randomUUID(),trip_id:'demo',departure_label:'Oct 16-18, 2026',travellers:2,
 full_name:'Demo Customer',email:'demo@example.com',phone:'9999999999',alternate_phone:'',participant_names:['Demo One','Demo Two'],
 special_requests:'TEST ONLY',coupon_code:'',expected_total:8998});
const catalog=()=>({version:1,trips:{demo:{title:'Demo Trip',active:true,price:4499,departures:[{label:'Oct 16-18, 2026',date:'2026-10-16',cutoff:'2026-10-17T16:30:00Z'}]}},showCoupons:true,coupons:[]});
function environment() {
 const records=new Map(),sent=[],leases=new Set();let stored=0;
 const deps={now:()=>new Date('2026-10-12T12:00:00Z'),hash:async s=>crypto.createHash('sha256').update(s).digest('hex'),
  find:async key=>records.get(key),catalog:async()=>catalog(),
  accept:async (fields,hash)=>{
   let record=records.get(fields.idempotency_key);
   if (!record) {stored++;record={...fields,id:crypto.randomUUID(),booking_reference:'TWT-DEMO',request_hash:hash,
    total_amount:fields.subtotal-fields.discount_amount,telegram_status:'pending',email_status:'pending',telegram_attempts:0,email_attempts:0};records.set(fields.idempotency_key,record);}
   return {booking:record};
  },claim:async (id,kind)=>{
   const record=[...records.values()].find(r=>r.id===id),key=id+kind;
   if (leases.has(key) || record[kind+'_status']==='sent' || record[kind+'_attempts']>=5) return null;
   leases.add(key);record[kind+'_attempts']++;return {...record};
  },send:async(kind,row)=>{sent.push(kind);return {sent:true,messageId:6};},
  finish:async(row,kind,success)=>{
   const record=records.get(row.idempotency_key);record[kind+'_status']=success?'sent':'failed';leases.delete(row.id+kind);
  },pause:async()=>{}};
 return {deps,records,sent,count:()=>stored};
}
test('blank optional notes keep the payment envelope and retries save only once',async()=>{
 const {acceptRequest,paymentReport,telegramText,telegramParts}=await core;
 const {leadTelegramText}=await import('../supabase/functions/checkout-started/core.mjs');
 const {deps,records,count}=environment();
 deps.catalog=async()=>({...catalog(),payment:{checkoutVersion:2}});
 const report={mode:'direct',type:'half',amount:4499,transactionId:'DEMO12345'};
 const person={name:'Demo',age:21,phone:'9999999999',email:'demo@example.com',pickup:'Central'};
 const body={...input(),traveller_details:[person,{...person,name:'Second'}],special_requests:require('../js/payment-options').reportText(report,'')};
 await acceptRequest(body,deps); await acceptRequest(body,deps);
 assert.equal(count(),1);
 const row=records.get(body.idempotency_key);
 assert.deepEqual(paymentReport(row.special_requests),report);
 for(const message of [telegramText(row),leadTelegramText({...row,special_requests:'Window seat'})]){
   assert.match(message,/Traveller 2: Second · Age 21/);assert.match(message,/Pickup: Central/);
   assert.doesNotMatch(message,/TWT_PAYMENT/);
 }
 const parts=telegramParts(telegramText({...row,traveller_details:Array(50).fill(person)}));
 assert.ok(parts.length>1&&parts.every(p=>p.length<=4096));
 assert.match(parts.at(-1),/Traveller 50/);
});
test('catalogue generator reflects the actual website settings',()=>{
 const result=buildCatalog(path.resolve(__dirname,'..'));
 assert.equal(result.version,1);assert.ok(Object.keys(result.trips).length>10);
 for(const trip of Object.values(result.trips)) {assert.ok(Number.isFinite(trip.price));for(const departure of trip.departures)assert.ok(Number.isFinite(Date.parse(departure.cutoff)));}
});

test('published catalogue excludes sold-out dates even without the legacy closed flag',()=>{
 const fs=require('node:fs'),os=require('node:os'),root=fs.mkdtempSync(path.join(os.tmpdir(),'twt-status-catalog-'));
 try{
  fs.mkdirSync(path.join(root,'js'));
  fs.writeFileSync(path.join(root,'js/booking-config.json'),JSON.stringify({enabled:false}));
  fs.writeFileSync(path.join(root,'js/commerce-config.json'),JSON.stringify({payment:{},coupons:[]}));
  fs.writeFileSync(path.join(root,'js/trips-data.js'),'const tripsData={demo:{title:"Demo",price:"4499",availableDates:["Jan 1-3, 2099","Jan 8-10, 2099"],soldOutDepartures:["2099-01-01/2099-01-03"]}};');
  const result=buildCatalog(root);
  assert.deepEqual(Array.from(result.trips.demo.departures,row=>row.dateKey),['2099-01-08/2099-01-10']);
 }finally{
  if(!path.resolve(root).startsWith(path.resolve(os.tmpdir())+path.sep+'twt-status-catalog-'))throw Error('Unexpected temporary test path');
  fs.rmSync(root,{recursive:true,force:true});
 }
});
test('publishing rejects privileged or incorrect project keys',()=>{
 const key=role=>'header.'+Buffer.from(JSON.stringify({role,ref:'vdxunrhcahgkwtzvjjdj'})).toString('base64url')+'.signature';
 assert.doesNotThrow(()=>validatePublicConfig({enabled:true,anonKey:key('anon')}));
 assert.throws(()=>validatePublicConfig({enabled:true,anonKey:key('service_role')}),/public/);
 assert.throws(()=>validatePublicConfig({enabled:true,anonKey:'sb_secret_private'}),/public/);
});
test('server rejects altered totals, expired dates and invalid contact details',async()=>{
 const {normalizeRequest,bookingFromCatalog}=await core;
 assert.throws(()=>normalizeRequest({...input(),travellers:-1}),/invalid_request/);
 assert.throws(()=>normalizeRequest({...input(),email:'invalid'}),/invalid_request/);
 assert.throws(()=>bookingFromCatalog({...input(),expected_total:1},catalog(),new Date('2026-10-12T12:00:00Z')),/quote_changed/);
 assert.throws(()=>bookingFromCatalog(input(),catalog(),new Date('2026-11-01')),/departure_unavailable/);
 const quoted=bookingFromCatalog(input(),catalog(),new Date('2026-10-12'));assert.equal(quoted.subtotal,8998);assert.equal(quoted.price_per_person,4499);
});
test('coupon rules recompute the price and fail closed on expiry',async()=>{
 const {bookingFromCatalog}=await core;const data=catalog();data.coupons=[{code:'DEMO',type:'percent',value:10,maxDiscount:500,expiresAt:'2026-10-15T00:00:00Z'}];
 const request={...input(),coupon_code:'DEMO',expected_total:8498};
 assert.equal(bookingFromCatalog(request,data,new Date('2026-10-12')).discount_amount,500);
 assert.throws(()=>bookingFromCatalog(request,data,new Date('2026-10-16')),/quote_changed/);
});
test('duplicate requests return the same reference without resending alerts',async()=>{
 const {acceptRequest}=await core;const env=environment(),request=input();
 const first=await acceptRequest(request,env.deps),second=await acceptRequest(request,env.deps);
 assert.deepEqual(second,first);assert.equal(env.count(),1);assert.deepEqual(env.sent.sort(),['email','telegram']);
 await assert.rejects(()=>acceptRequest({...request,full_name:'Changed'},env.deps),/request_conflict/);
 // A lost response can be recovered even after trip dates or prices change.
 env.deps.catalog=()=>{throw Error('should not revalidate an already accepted request');};
 assert.deepEqual(await acceptRequest(request,env.deps),first);
});
test('notification failures keep the stored booking and still try both channels',async()=>{
 const {acceptRequest}=await core;const env=environment();
 env.deps.send=async(kind)=>{env.sent.push(kind);if(kind==='telegram')throw Error('network');return {sent:true};};
 const response=await acceptRequest(input(),env.deps);
 assert.equal(response.accepted,true);assert.equal(env.count(),1);
 const record=[...env.records.values()][0];assert.equal(record.telegram_status,'failed');assert.equal(record.email_status,'sent');
});
test('temporary provider errors get one bounded retry',async()=>{
 const {acceptRequest}=await core;const env=environment();let attempts=0;
 env.deps.send=async(kind)=>{env.sent.push(kind);if(kind==='telegram' && ++attempts===1)return {sent:false,temporary:true};return {sent:true};};
 await acceptRequest(input(),env.deps);assert.equal(attempts,2);assert.equal(env.sent.filter(k=>k==='email').length,1);
});
test('a failed status write does not resend an uncertain delivery or block the other channel',async()=>{
 const {acceptRequest}=await core;const env=environment(),originalFinish=env.deps.finish;
 env.deps.finish=async(...args)=>{if(args[1]==='telegram')throw Error('database');return originalFinish(...args);};
 const response=await acceptRequest(input(),env.deps);assert.equal(response.accepted,true);
 assert.equal(env.sent.filter(k=>k==='telegram').length,1);assert.equal(env.sent.filter(k=>k==='email').length,1);
});
test('concurrent retries share one booking and notification leases',async()=>{
 const {acceptRequest}=await core;const env=environment(),request=input();
 const results=await Promise.all([acceptRequest(request,env.deps),acceptRequest(request,env.deps)]);
 assert.equal(results[0].booking_reference,results[1].booking_reference);assert.equal(env.count(),1);
 assert.equal(env.sent.filter(k=>k==='telegram').length,1);assert.equal(env.sent.filter(k=>k==='email').length,1);
});


test('each trip enforces its own traveller cap before accepting a booking',async()=>{
 const {bookingFromCatalog}=await core;
 const now=new Date('2026-10-12T12:00:00Z'),data=catalog();
 data.trips.demo.maxTravellers=1;
 assert.throws(()=>bookingFromCatalog(input(),data,now),/traveller_limit/);
 data.trips.demo.maxTravellers=2;
 assert.doesNotThrow(()=>bookingFromCatalog(input(),data,now));
 data.trips.demo.maxTravellers=0;
 assert.throws(()=>bookingFromCatalog(input(),data,now),/service_unavailable/);
});
test('departure overrides determine the payable amount and reject a stale standard price', async () => {
 const {bookingFromCatalog}=await core;
 const data=catalog(), now=new Date('2026-10-12');
 data.trips.demo.departures[0].price=4999;
 assert.throws(()=>bookingFromCatalog(input(),data,now),/quote_changed/);
 const booking=bookingFromCatalog({...input(),expected_total:9998},data,now);
 assert.equal(booking.price_per_person,4999);
 assert.equal(booking.subtotal,9998);
});
test('traveller details require one valid record per seat and a configured pickup point', async () => {
 const {normalizeRequest,bookingFromCatalog}=await core;
 const data=catalog(), now=new Date('2026-10-12');
 data.trips.demo.pickupPoints=['Central'];
 const person={name:'Demo Traveller',age:30,phone:'9999999999',email:'demo@example.com',pickup:'Central'};
 const valid={...input(),traveller_details:[person,{...person,name:'Second Traveller'}]};
 assert.equal(bookingFromCatalog(normalizeRequest(valid),data,now).traveller_details.length,2);
 assert.throws(()=>normalizeRequest({...valid,traveller_details:[person]}),/invalid_request/);
 assert.throws(()=>normalizeRequest({...valid,traveller_details:[person,{...person,age:121}]}),/invalid_request/);
 assert.throws(()=>bookingFromCatalog(normalizeRequest({...valid,traveller_details:[person,{...person,pickup:'Other'}]}),data,now),/invalid_request/);
});
