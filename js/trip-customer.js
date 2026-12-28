(function(){
 'use strict';
 document.addEventListener('DOMContentLoaded',()=>{
  document.getElementById('lightboxImage')?.addEventListener('load',hideLoader);
  document.getElementById('lightboxImage')?.addEventListener('error',hideLoader);
  const id=getTripFromURL(),trip=typeof tripsData==='object'?tripsData[id]:null;
  if(!trip)return;
  TripDecision.preserveAnchors(document,window.location);
  // Preserve authored emojis, including variation selectors and joined sequences.
  const clean=text=>String(text||'').replace(/\s+/g,' ').trim();
  let heading=clean(trip.title);const letters=heading.replace(/[^A-Za-z]/g,'');if(letters&&letters===letters.toUpperCase())heading=heading.toLowerCase().replace(/\b[a-z]/g,c=>c.toUpperCase());TripText.set(document.getElementById('tripTitle'),heading);
  document.querySelectorAll('.itinerary-accordion li,.itinerary-accordion h3,.day-badge,.highlights-list li').forEach(el=>{if(!el.querySelector('strong,em'))TripText.set(el,clean(el.textContent));});
  document.getElementById('thingsToCarryGrid').closest('details').hidden=Array.isArray(trip.thingsToCarry)&&!trip.thingsToCarry.length;
  const select=document.getElementById('dateSelect'),people=document.getElementById('peopleCount'),card=document.getElementById('bookingCard');
  const policyPanel=document.getElementById('tripCancellation');
  if(policyPanel){
   const policyLink=document.createElement('a');policyLink.className='booking-policy-link';policyLink.textContent='Cancellation terms';policyLink.href=location.pathname+location.search+'#tripCancellation';
   card.querySelector('.booking-price-note').append(policyLink);
   const syncPolicyLink=()=>{policyLink.hidden=policyPanel.hidden;};syncPolicyLink();
   new MutationObserver(syncPolicyLink).observe(policyPanel,{attributes:true,attributeFilter:['hidden']});
  }
  const stepper=document.createElement('div');
  stepper.className='people-stepper';
  people.before(stepper);
  function step(label,delta) {
   const button=document.createElement('button');
   button.type='button';button.textContent=delta>0?'+':'−';
   button.setAttribute('aria-label',label);
   button.addEventListener('click',()=>{
    const target=people.selectedIndex+delta;
    if(!people.disabled && people.options[target] && !people.options[target].disabled){
     people.selectedIndex=target;
     people.dispatchEvent(new Event('change',{bubbles:true}));
    }
   });
   return button;
  }
  const minus=step('Remove traveller',-1),plus=step('Add traveller',1);
  stepper.append(minus,people,plus);
  function limits(){
   minus.disabled=people.disabled||people.selectedIndex<=0;
   plus.disabled=people.disabled||people.selectedIndex>=people.options.length-1;
  }
  people.addEventListener('change',limits);limits();
  new MutationObserver(limits).observe(people,{childList:true,attributes:true,attributeFilter:['disabled']});
  const continueButton=document.getElementById('bookNowBtn');
  const totalLabel=card.querySelector('.total-price > span');
  const labelTotal=()=>{if(totalLabel)totalLabel.textContent='Total for '+people.value+(people.value==='1'?' traveller':' travellers');};
  people.addEventListener('change',labelTotal);labelTotal();
  const nextStep=document.createElement('p');nextStep.className='booking-next-step';nextStep.textContent='Next: traveller details, then UPI payment. Accepting bookings means you can submit a booking; your seat is confirmed after our team checks payment and availability. Track updates in My Booking.';continueButton.after(nextStep);
  const comparison=document.createElement('details');
  comparison.className='fare-compare';
  const caption=document.createElement('summary');
  caption.textContent='Compare departures';
  comparison.append(caption);
  select.closest('.form-group')?.after(comparison);
  if(!comparison.isConnected)select.after(comparison);
  function compare(){
   const dates=TripDateUtils.getUpcomingDateRanges(trip);
   comparison.hidden=dates.length<2;
   comparison.replaceChildren(caption);
   dates.forEach((range,index)=>{
    const button=document.createElement('button');
    button.type='button';
    const chosen=select.value===range.originalLabel;
    button.setAttribute('aria-pressed',String(chosen));
    button.textContent=(chosen?'✓ ':'')+(index===0?'Next · ':'')+range.shortLabel+' · '+TripDateUtils.displayPrice(trip,range.originalLabel)+' · '+TripDateUtils.departureStatus(trip,range.key).label;
    button.onclick=()=>{
     if(!select.disabled && [...select.options].some(o=>o.value===range.originalLabel&&!o.disabled)){
      select.value=range.originalLabel;comparison.open=false;select.dispatchEvent(new Event('change',{bubbles:true}));select.focus();
     }
    };
    comparison.append(button);
   });
  }
  select.addEventListener('change',compare);compare();
  const departureState=document.createElement('p');departureState.id='selectedDepartureStatus';departureState.className='departure-status';departureState.setAttribute('role','status');departureState.hidden=true;select.after(departureState);
  const alternatives=document.createElement('div');
  alternatives.className='booking-next-step';
  alternatives.hidden=true;
  const alternativesLabel=document.createElement('p');
  alternativesLabel.textContent='No dates are open for this trip. Try another departure or ask us about new dates.';
  const browse=document.createElement('a');
  browse.href='trips.html?weekend-trips=1&when=weekend';
  browse.textContent='Browse trips this weekend';
  const ask=document.createElement('a');
  ask.href='https://wa.me/917019235581?text='+encodeURIComponent('Hi! Are there new dates for '+clean(trip.title)+'?');
  ask.textContent='Ask on WhatsApp';
  alternatives.append(alternativesLabel,browse,' · ',ask);
  nextStep.after(alternatives);
  const soldOutNotice=document.createElement('p');
  soldOutNotice.id='soldOutDates';
  soldOutNotice.className='sold-out-notice';
  soldOutNotice.hidden=true;
  departureState.after(soldOutNotice);
  const dateFeedback=document.createElement('p');dateFeedback.id='departureFeedback';dateFeedback.className='booking-date-feedback';dateFeedback.setAttribute('role','status');dateFeedback.hidden=true;select.after(dateFeedback);
  select.setAttribute('aria-describedby',[select.getAttribute('aria-describedby'),'departureFeedback','soldOutDates'].filter(Boolean).join(' '));
  const updateBookingAction=()=>{
   const valid=!!TripDecision.matchingDeparture(trip,select.value);
   continueButton.textContent=select.disabled?'Dates unavailable':valid?'Continue to traveller details':'Choose a departure date';
   continueButton.setAttribute('aria-disabled',String(select.disabled));
   departureState.hidden=!valid;
   if(valid){const state=TripDateUtils.departureStatus(trip,TripDateUtils.parseTripDateRange(select.value).key);departureState.textContent=state.label;departureState.dataset.status=state.key;}
   if(valid){dateFeedback.hidden=true;select.removeAttribute('aria-invalid');}
  };
  select.addEventListener('change',updateBookingAction);
  const essentials=document.createElement('div');essentials.className='trip-essentials';document.getElementById('tripTitle').after(essentials);
  const fragment=document.createDocumentFragment();
  [trip.duration,trip.difficulty].filter(Boolean).forEach(text=>{const chip=document.createElement('span');chip.textContent=text;fragment.append(chip);});essentials.append(fragment);
  const priceChip=document.createElement('span');essentials.append(priceChip);
  const syncPrice=()=>{priceChip.textContent=TripDateUtils.displayPrice(trip,select.value)+' / person';};select.addEventListener('change',syncPrice);syncPrice();
  const dateChip=document.createElement('span');essentials.append(dateChip);
  const suppliedPeople=new URLSearchParams(location.search).get('people');if([...people.options].some(option=>option.value===suppliedPeople)){people.value=suppliedPeople;updateTotal();}
  function refresh(){
   labelTotal();
   const chosen=select.value,ranges=TripDateUtils.getUpcomingDateRanges(trip,new Date());
   select.replaceChildren();const placeholder=new Option(ranges.length?'Choose a date':TripDateUtils.unavailableDateLabel(trip,new Date()),'');select.add(placeholder);
   for(const range of ranges){const fare=TripDateUtils.departurePricing(trip,range.originalLabel);select.add(new Option(range.originalLabel+' — '+(fare?TripDateUtils.formatPrice(fare.price):trip.price)+' / person',range.originalLabel));}
   select.disabled=!ranges.length;
   alternatives.hidden=ranges.length>0;
   const soldOut=TripDateUtils.getUpcomingDateRanges({...trip,closedDepartures:[],soldOutDepartures:[]},new Date()).filter(range=>(trip.soldOutDepartures||[]).includes(range.key));
   soldOutNotice.hidden=!soldOut.length;
   soldOutNotice.replaceChildren();
   if(soldOut.length){
    const badge=document.createElement('strong');
    badge.textContent='Sold out';
    const dates=document.createElement('span');
    dates.textContent=soldOut.map(range=>range.shortLabel).join(', ');
    soldOutNotice.append(badge,' ',dates);
   }
   if(ranges.some(range=>range.originalLabel===chosen))select.value=chosen;
   else if(chosen){const notice=document.createElement('p');notice.className='booking-expired';notice.setAttribute('role','status');notice.textContent='The selected departure has closed. Please choose another date.';card.querySelector('.booking-expired')?.remove();select.after(notice);}
   dateChip.textContent=ranges.length?'Next: '+ranges[0].shortLabel:TripDateUtils.unavailableDateLabel(trip,new Date());
   select.dispatchEvent(new Event('change'));
  }
  refresh();setInterval(refresh,30000);window.addEventListener('pageshow',refresh);
  const originalCheckout=window.goToCheckout;
  window.goToCheckout=event=>{
   if(!TripDecision.matchingDeparture(trip,select.value)){
    event.preventDefault();refresh();
    dateFeedback.textContent=select.disabled?'No departures are available. Please contact our team.':'Choose a departure date above to continue.';
    dateFeedback.hidden=false;select.setAttribute('aria-invalid','true');select.focus();return false;
   }
   return originalCheckout(event);
  };
  const dialog=document.createElement('dialog');dialog.className='booking-dialog';dialog.setAttribute('aria-label','Choose date and travellers');
  const close=document.createElement('button');close.className='booking-dialog-close';close.type='button';close.textContent='×';close.setAttribute('aria-label','Close date selection');dialog.append(close);document.body.append(dialog);
  const anchor=document.createComment('Booking card position');card.before(anchor);
  // Move the same form, including its values and handlers, into the reading order on phones.
  const desktopAnchor=document.createComment('Desktop booking position');anchor.before(desktopAnchor);
  const mobileBooking=document.createElement('section');mobileBooking.className='mobile-booking-section';mobileBooking.setAttribute('aria-label','Trip dates and price');
  const mobileContainer=document.createElement('div');mobileContainer.className='container';mobileBooking.append(mobileContainer);
  document.querySelector('.trip-main').append(mobileBooking);
  const phoneLayout=matchMedia('(width < 1000px)');
  function placeBooking(){
   mobileBooking.hidden=!phoneLayout.matches;
   if(phoneLayout.matches)mobileContainer.append(anchor);else desktopAnchor.after(anchor);
   if(!dialog.open)anchor.after(card);
  }
  placeBooking();phoneLayout.addEventListener('change',()=>{if(dialog.open)dialog.close();placeBooking();});
  close.addEventListener('click',()=>dialog.close());dialog.addEventListener('close',()=>anchor.after(card));
  card.querySelectorAll('.booking-package-link,.booking-pickup-link,.booking-policy-link').forEach(link=>link.addEventListener('click',event=>{
   event.preventDefault();if(dialog.open)dialog.close();
   const panel=document.getElementById(link.classList.contains('booking-pickup-link')?'tripPickup':link.classList.contains('booking-policy-link')?'tripCancellation':'tripIncludes');if(panel){if(panel.tagName==='DETAILS')panel.open=true;requestAnimationFrame(()=>{panel.scrollIntoView({block:'start',behavior:'auto'});panel.setAttribute('tabindex','-1');panel.focus({preventScroll:true});});}
  }));
  function open(event){if(!matchMedia('(max-width:767px)').matches)return;event.preventDefault();refresh();dialog.append(card);if(!dialog.open)dialog.showModal();select.focus();}
  document.querySelectorAll('.trip-section-links a').forEach(link=>{if(link.href.includes('#bookingCard'))link.addEventListener('click',open);});
  document.querySelector('.trip-hero-gallery a[href*="#bookingCard"]')?.addEventListener('click',open);
  const bar=document.getElementById('mobileBookBtn'),oldLink=bar?.querySelector('a');
  if(bar&&typeof IntersectionObserver==='function'){
   new IntersectionObserver(([entry]) => document.body.classList.toggle('booking-in-view',entry.isIntersecting),
     {rootMargin:'-100px 0px -80px'}).observe(card);
   // Keep the fixed action available while reading, without duplicating the visible form action.
   new IntersectionObserver(entries=>bar.classList.toggle('inline-booking-visible',entries[0].isIntersecting),{rootMargin:'-80px 0px -90px 0px'}).observe(continueButton);
  }
  if(oldLink){const link=oldLink.cloneNode(true);oldLink.replaceWith(link);link.addEventListener('click',open);
   const update = () => {
    const range = TripDateUtils.parseTripDateRange(select.value);
    const count = Number(people.value);
    const total = document.getElementById('totalAmount').textContent;

    link.querySelector('.float-cta').textContent =
     select.disabled ? 'Dates unavailable' : range ? 'Review booking' : 'View dates';
    link.querySelector('#floatPrice').firstChild.textContent = range
     ? total + ' total'
     : TripDateUtils.displayPrice(trip,select.value) + ' / person';
    const date = link.querySelector('.mobile-book-date');
    if (date) date.textContent = range
     ? range.shortLabel + ' · ' + count + (count === 1 ? ' traveller' : ' travellers')
     : 'Pick your departure';
    link.setAttribute('aria-label', range ? 'Review date, travellers and total' : 'Choose dates and travellers to book');
    link.setAttribute('aria-haspopup', 'dialog');
   };
   select.addEventListener('change', update);
   people.addEventListener('change', update);
   update();
  }
 });
}());
