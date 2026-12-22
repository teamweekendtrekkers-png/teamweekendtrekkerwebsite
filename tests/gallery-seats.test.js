const test=require('node:test');
const assert=require('node:assert/strict');
const dates=require('../js/trip-date-utils');
const people=require('../js/trip-travellers');
test('per-departure seats constrain checkout and the booking service',async()=>{
 const label='Dec 25-27, 2099',key=dates.parseTripDateRange(label).key;
 const trip={seatCounts:JSON.stringify({[key]:2}),availableDates:[label]};
 assert.equal(people.limit(trip,label),2);
 assert.equal(people.limit(trip,'Dec 28-30, 2099'),50);
 const {bookingFromCatalog}=await import('../supabase/functions/booking-request/core.mjs');
 for(const seatsLeft of [0,2]){
  assert.throws(()=>bookingFromCatalog({trip_id:'x',departure_label:label,travellers:3},{trips:{x:{active:true,price:5000,departures:[{label,cutoff:'2099-12-20',seatsLeft}]}}}), e=>e.code===(seatsLeft?'traveller_limit':'departure_unavailable'));
 }
});
