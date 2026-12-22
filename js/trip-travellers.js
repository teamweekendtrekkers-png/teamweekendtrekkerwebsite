(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.TripTravellers=api;}(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 function limit(trip,label){
  const value=trip?.maxTravellers;
  const cap=Number.isInteger(value)&&value>=1&&value<=50?value:50;
  if(!trip?.seatCounts)return cap;
  const dates=typeof module==='object'&&module.exports?require('./trip-date-utils'):globalThis.TripDateUtils;
  const selected=label??new URLSearchParams(globalThis.location?.search).get('date');
  return Math.min(cap,dates.seatsLeft(trip,dates.parseTripDateRange(selected||'')?.key)??cap);
 }
 function valid(trip,value,label){return Number.isInteger(value)&&value>=1&&value<=limit(trip,label);}
 function populate(select,trip,label){if(!select)return;const previous=Number(select.value)||1;select.replaceChildren();for(let n=1;n<=limit(trip,label);n++){const option=select.ownerDocument.createElement('option');option.value=String(n);option.textContent=n===1?'1 Person':n+' People';select.append(option);}select.value=String(Math.min(previous,limit(trip,label)));}
 return {limit,valid,populate};
}));
