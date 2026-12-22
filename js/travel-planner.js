(function(root,factory){
 const api=factory(typeof module==='object'&&module.exports?require('./trip-date-utils'):root.TripDateUtils);
 if(typeof module==='object'&&module.exports)module.exports=api;
 else{root.TravelPlanner=api;root.document.addEventListener('DOMContentLoaded',()=>api.init(root));}
}(typeof globalThis!=='undefined'?globalThis:this,function(dates){
 'use strict';
 const clean=(value,max=200)=>String(value??'').trim().slice(0,max);
 function entries(trips,reference=new Date()){
  return trips.flatMap(trip=>dates.getUpcomingDateRanges({...trip,closedDepartures:[],soldOutDepartures:[]},reference).map(range=>({trip,range,status:dates.departureStatus(trip,range.key)}))).sort((a,b)=>a.range.start-b.range.start||clean(a.trip.title).localeCompare(clean(b.trip.title)));
 }
 function collections(trips,discovery,reference=new Date()){
  const active=trips.filter(trip=>dates.getUpcomingDateRanges(trip,reference).length);
  const options=[{title:'Weekend escapes',subtitle:'Find your next Friday departure',when:'next-weekend'},{title:'Cultural experiences',subtitle:'Temples, traditions and heritage',experience:'heritage'},{title:'Trails & outdoors',subtitle:'Explore hills and walking trails',experience:'trek'},{title:'Longer getaways',subtitle:'Three days or more',long:true}];
  return options.map(option=>({...option,trips:discovery.filterTrips(active,{when:option.when,experience:option.experience,collection:option.long?'long':''},reference)})).filter(item=>item.trips.length);
 }
 function enquiryPayload(values){
  const name=clean(values.name,100),phone=clean(values.phone,25).replace(/[\s()+-]/g,''),travellers=Number(values.travellers);
  if(name.length<2||!/^\d{10,15}$/.test(phone)||!Number.isInteger(travellers)||travellers<1||travellers>100)throw Error('Enter your name, a valid phone number and 1–100 travellers.');
  const type=values.type==='group'?'Custom group trip':'Callback request';
  const budget=clean(values.budget, 12);
  if(type==='Custom group trip' && budget && !/^[1-9]\d{0,6}$/.test(budget))throw Error('Enter a valid budget per person.');
  return {access_key:'519286b7-8c28-4093-8cf1-6ad73f9233b7',subject:type+' · '+(clean(values.trip,180)||'Help choosing a trip'),from_name:'Team Weekend Trekkers Website',name,phone,
   message:[type,'Trip / destination: '+(clean(values.trip)||'Please help me choose'),'Preferred dates: '+(values.flexible==='on'&&type==='Custom group trip'?'Flexible':clean(values.date,100)||'Not specified'),'Travellers: '+travellers,...(type==='Custom group trip'&&budget?['Budget per person: ₹'+budget]:[]),'Notes: '+clean(values.notes,1500)].join('\n')};
 }
 async function init(win){
  const doc=win.document;if(typeof tripsData!=='object')return;
  const all=Object.entries(tripsData).map(([id,trip])=>({...trip,id}));
  const make=(tag,cls,text)=>{const node=doc.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;};
  const title=trip=>win.TripDiscovery?win.TripDiscovery.displayTitle(trip):clean(trip.cardTitle||trip.title);
  const button=(label,cls)=>{const node=make('button',cls,label);node.type='button';return node;};
  const enquiryButton=(label,id='',type='callback')=>{const node=button(label,'planner-enquiry');node.dataset.enquiryTrip=id;node.dataset.enquiryType=type;return node;};
  const currentId=typeof getTripFromURL==='function'?getTripFromURL():null,current=all.find(trip=>trip.id===currentId);
  // Store only trip IDs on this browser. Never persist traveller or checkout data.
  function readIds(key) {
   try {
    const ids = JSON.parse(win.localStorage.getItem(key) || '[]');
    return Array.isArray(ids) ? [...new Set(ids)].filter(id => all.some(t => t.id === id && t.isActive !== false)) : [];
   } catch { return []; }
  }
  const saved = readIds('twt.saved');
  const recent = readIds('twt.recent');
  function persist(key, ids) {
   try { win.localStorage.setItem(key, JSON.stringify(ids)); return true; }
   catch { return false; }
  }
  if (current && current.isActive !== false) {
   persist('twt.recent', [current.id,...recent.filter(id=>id!==current.id)].slice(0,6));
  }
  const controls = doc.getElementById('trip-discovery-controls');
  const warning = make('span','planner-muted');
  warning.setAttribute('role','status');
  const shelf = make('details','trip-shelf');
  const summary = make('summary');
  const rows = make('div','trip-shelf-rows');
  const compare = new Set();
  const table = make('div','trip-compare');
  const hint = make('p','planner-muted','Stored on this browser. Select two or three trips to compare.');
  shelf.append(summary,hint,rows,table,warning);
  if (controls) controls.before(shelf);
  function drawComparison() {
   table.replaceChildren();
   if(compare.size < 2) return;
   for(const id of compare) {
    const trip=all.find(t=>t.id===id);
    const next=dates.getUpcomingDateRanges(trip,new Date())[0];
    const box=make('div');
    const link=make('a','',title(trip));
    link.href=win.TripLinks.detailUrl(id);
    box.append(link,make('div','',trip.duration || 'Duration pending'),
      make('div','',trip.difficulty || 'Difficulty pending'),
      make('div','',next?.shortLabel || 'Dates pending'),
      make('strong','',next ? dates.displayPrice(trip,next.originalLabel) || '—' : '—'));
    table.append(box);
   }
  }
  function drawShelf() {
   shelf.hidden=!saved.length && !recent.length;
   summary.textContent='Saved ('+saved.length+') · Recently viewed ('+recent.length+')';
   rows.replaceChildren();
   for(const id of new Set([...saved,...recent])) {
    const trip=all.find(t=>t.id===id);
    const row=make('div');
    const check=make('input');
    check.type='checkbox';
    check.checked=compare.has(id);
    check.setAttribute('aria-label','Compare '+title(trip));
    check.onchange=()=>{
     if(check.checked && compare.size===3){check.checked=false;warning.textContent='Choose up to three trips.';return;}
     warning.textContent='';
     if(check.checked) compare.add(id); else compare.delete(id);
     drawComparison();
    };
    const link=make('a','',title(trip));
    link.href=win.TripLinks.detailUrl(id);
    const action=button(saved.includes(id)?'Remove':'Save','save-choice');
    action.dataset.saveTrip=id;
    row.append(check,link,action);
    rows.append(row);
   }
   if(recent.length){
    const clear=button('Clear recently viewed','save-choice');
    clear.onclick=()=>{
     recent.length=0;compare.clear();
     if(!persist('twt.recent',recent))warning.textContent='Browser storage is unavailable.';
     drawShelf();
    };
    rows.append(clear);
   }
   drawComparison();
  }
  if(controls)drawShelf();
  doc.addEventListener('homepage-cards-ready',syncButtons);
  function syncButtons(){
   for(const el of doc.querySelectorAll('.trip-card [data-save-trip]')){
    const active=saved.includes(el.dataset.saveTrip);
    el.setAttribute('aria-pressed',String(active));
    el.textContent=active?'Saved':'Save';
   }
  }
  doc.addEventListener('click',event=>{
   const el=event.target.closest('[data-save-trip]');
   if(!el)return;
   event.stopPropagation();
   const id=el.dataset.saveTrip;
   const index=saved.indexOf(id);
   if(index<0)saved.unshift(id);else saved.splice(index,1);
   if(!saved.includes(id)&&!recent.includes(id))compare.delete(id);
   const ok=persist('twt.saved',saved);
   if(controls)drawShelf();
   syncButtons();
   if(!ok)el.textContent='Storage unavailable';
   doc.dispatchEvent(new win.CustomEvent('trip-save-result',{detail:{saved:saved.includes(id),ok}}));
  },true);
  syncButtons();
  for(const container of doc.querySelectorAll('#tripsDynamicGrid, .trips-slider, .trips-grid')){
   new win.MutationObserver(syncButtons).observe(container,{childList:true});
  }
  const upcoming=doc.querySelector('#upcoming-batches .container')||doc.getElementById('trip-discovery-controls')?.parentElement;
  if(upcoming||current){
   const host=make('dialog','departure-calendar calendar-dialog');host.id='departure-calendar';host.setAttribute('aria-labelledby','departure-calendar-title');
   const header=make('div','calendar-dialog-header'),heading=make('h2','','Departure calendar'),close=button('×','calendar-dialog-close');heading.id='departure-calendar-title';close.setAttribute('aria-label','Close departure calendar');close.onclick=()=>host.close();header.append(heading,close);host.append(header);
   const trigger=button('','floating-calendar');trigger.setAttribute('aria-label','Browse departure calendar');trigger.setAttribute('aria-haspopup','dialog');trigger.setAttribute('aria-controls',host.id);trigger.setAttribute('aria-expanded','false');trigger.title='Departure calendar';
   trigger.innerHTML='<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18M8 15h.01M12 15h.01M16 15h.01M8 18h.01M12 18h.01M16 18h.01"/></svg>';
   const content=make('div','calendar-content'),navigation=make('div','calendar-navigation'),previous=button('←','calendar-arrow'),next=button('→','calendar-arrow'),caption=make('h3');
   previous.setAttribute('aria-label','Previous month');next.setAttribute('aria-label','Next month');navigation.append(previous,caption,next);
   const hint=make('p','planner-muted','Highlighted days are departure dates. Select a day to see trips. Dates follow India time.');
   const table=make('table','calendar-table');table.setAttribute('aria-label','Departure dates');
   const results=make('div','calendar-results');results.setAttribute('aria-live','polite');
   const holidaysList=make('div','calendar-holidays');
   content.append(navigation,hint,table,results,holidaysList);host.append(content);
   doc.body.append(host,trigger);let focusAfterClose=trigger;
   // Dock the same calendar beside the booking heading while the form is visible.
   const booking=current && doc.getElementById('bookingCard');
   if(booking && window.IntersectionObserver){
    const narrow=matchMedia('(width < 1000px)');
    let visible=false;
    const dock=()=>{
     const target=visible && narrow.matches ? booking : doc.body;
     if(trigger.parentNode!==target && !host.open && doc.activeElement!==trigger)target.append(trigger);
    };
    new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;dock();}).observe(booking);
    narrow.addEventListener('change',dock);
    trigger.addEventListener('blur',()=>requestAnimationFrame(dock));
   }
   if(!current){
    const shortcuts=make('nav','mobile-shortcuts');shortcuts.setAttribute('aria-label','Mobile shortcuts');
    const icon=path=>'<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+path+'</svg>';
    const items=[['Home','index.html','<path d="m3 10 9-7 9 7v10H14v-6h-4v6H3z"/>'],['2 Days / 1 Night','trips.html?duration=2d-1n','<path d="M3 12h16m-6-6 6 6-6 6"/>'],null,['3 Days / 2 Nights','trips.html?duration=3d-2n','<rect x="4" y="7" width="16" height="14" rx="2"/><path d="M9 7V4h6v3M4 12h16"/>'],['WhatsApp',doc.querySelector('.whatsapp-float')?.href||'https://wa.me/917019235581','<path d="M21 11.5a9 9 0 0 1-13.5 7.8L3 21l1.7-4.5A9 9 0 1 1 21 11.5z"/><path d="M8 8c0 4 4 7 7 7l1-2-3-1-1 1-2-2 1-1-1-2z"/>']];
    let calendarSlot;
    for(const item of items){
     if(!item){calendarSlot=make('div','mobile-shortcut-calendar');const label=make('span','','Calendar');label.setAttribute('aria-hidden','true');calendarSlot.append(label);shortcuts.append(calendarSlot);continue;}
     const link=make('a');link.href=item[1];link.innerHTML=icon(item[2]);link.append(make('span','',item[0]));
     if(item[0]==='WhatsApp'){link.target='_blank';link.rel='noopener';}
     const catalogue=/\/trips\.html$/.test(win.location.pathname);
     const duration=new URL(link.href).searchParams.get('duration');
     if(duration){
      const label=link.lastElementChild;label.className='mobile-duration-label';
      const [days,nights]=item[0].split(' / ');
      label.replaceChildren(make('span','',days),make('span','',nights));
      link.setAttribute('aria-label',item[0]);
      const sync=()=>{
       const active=catalogue&&new URLSearchParams(win.location.search).get('duration')===duration;
       if(active)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
      };
      win.addEventListener('tripdurationchange',sync);win.addEventListener('popstate',sync);sync();
     } else if(item[0]==='Home'&&!catalogue)link.setAttribute('aria-current','page');
     shortcuts.append(link);
    }
    doc.body.append(shortcuts);doc.body.classList.add('has-mobile-shortcuts');
    const mobileShortcuts=win.matchMedia('(max-width:767px)'),placeShortcut=()=>{if(mobileShortcuts.matches)calendarSlot.prepend(trigger);else doc.body.append(trigger);};
    mobileShortcuts.addEventListener('change',placeShortcut);placeShortcut();
   }
   host.addEventListener('close',()=>{trigger.setAttribute('aria-expanded','false');focusAfterClose.focus();focusAfterClose=trigger;});
   host.addEventListener('click',event=>{if(event.target!==host)return;const r=host.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)host.close();});
   let month,selected='',data=[],holidays=[],tripPositions=new Map();const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
   const monthKey=date=>date.toISOString().slice(0,7);
   month=today().slice(0,7);
   function render(focusDay=false){
    data=entries(current?[current]:all);const visible=data.filter(item=>item.range.startKey.startsWith(month));
    if(!visible.some(item=>item.range.startKey===selected))selected=visible[0]?.range.startKey||'';
    caption.textContent=new Intl.DateTimeFormat('en-IN',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01T00:00:00Z'));
    const first=new Date(month+'-01T00:00:00Z'),offset=(first.getUTCDay()+6)%7,days=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
    const head=make('thead'),header=make('tr');for(const label of ['Mon','Tue','Wed','Thu','Fri','Sat','Sun']){const cell=make('th','',label);cell.scope='col';header.append(cell);}head.append(header);
    const monthHolidays=holidays.filter(item=>item.date.startsWith(month));
    hint.textContent=monthHolidays.length?'Tap a highlighted date to see trips. ◆ marks a holiday.':'Highlighted days are departure dates. Select a day to see trips. Dates follow India time.';
    const holidaysByDate=new Map(monthHolidays.map(item=>[item.date,item.name]));
    const body=make('tbody');let row;
    for(let index=0;index<Math.ceil((offset+days)/7)*7;index++){
     if(index%7===0){row=make('tr');body.append(row);}const cell=make('td');row.append(cell);const day=index-offset+1;if(day<1||day>days)continue;
     const key=month+'-'+String(day).padStart(2,'0'),matches=visible.filter(item=>item.range.startKey===key);
     const holiday=holidaysByDate.get(key);
     if(holiday){cell.classList.add('calendar-holiday');cell.title=holiday;}
     if(!matches.length){
      const empty=make('span','calendar-empty-day',String(day));
      if(holiday)empty.append(make('span','sr-only',', '+holiday));
      cell.append(empty);continue;
     }
     const node=button(String(day),'calendar-day');node.dataset.day=key;node.setAttribute('aria-pressed',String(selected===key));node.setAttribute('aria-label',`${day} ${caption.textContent}: ${matches.length} ${matches.length===1?'departure':'departures'}`);
     if(holiday)node.setAttribute('aria-label',node.getAttribute('aria-label')+', '+holiday);
     node.append(make('small','',String(matches.length)));if(key===today())node.setAttribute('aria-current','date');node.onclick=()=>{selected=key;render(true);};cell.append(node);
    }
    table.replaceChildren(head,body);results.replaceChildren();
    if(!visible.length)results.append(make('p','planner-muted','No scheduled departures this month. Try the next month or ask us about new dates.'));
    else{
     const departures=visible.filter(item=>item.range.startKey===selected);
     const dateLabel=new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(selected+'T00:00:00Z'));
     results.append(make('h4','',dateLabel+' · '+departures.length+(departures.length===1?' trip':' trips')));
     const usedColours=new Set();
     const baseColours=win.DepartureColors?.palettes||{};
     const palette={...baseColours,
      coral:{background:'#fff0e8',accent:'#923b30'},
      indigo:{background:'#eeefff',accent:'#383d8a'},
      olive:{background:'#f3f5db',accent:'#4b561e'},
      plum:{background:'#f9edf6',accent:'#76316b'},
     };
     const colourKeys=Object.keys(palette);
     if(tripPositions.size){
      const position=item=>tripPositions.get(item.trip.id)??tripPositions.size;
      departures.sort((a,b)=>position(a)-position(b));
     }
     for(const item of departures){
      const card=make('article','calendar-departure'),link=make('a','',title(item.trip));
      const configured=item.trip.batchColor;
      const preferred=win.DepartureColors?.key(undefined,item.trip.id);
      const colour=Object.hasOwn(baseColours,configured)?configured:
       preferred&&!usedColours.has(preferred)?preferred:colourKeys.find(key=>!usedColours.has(key))||preferred||colourKeys[0];
      usedColours.add(colour);
      card.style.setProperty('--trip-date-accent',palette[colour].accent);
      card.style.setProperty('--trip-date-bg',palette[colour].background);
      const bookable=['available','confirmed'].includes(item.status.key);link.href=bookable?win.TripLinks.departureUrl(item.trip.id,item.range.originalLabel):win.TripLinks.detailUrl(item.trip.id);
      card.append(link,make('p','planner-muted',item.range.fullLabel));const status=make('span','departure-status',item.status.label);status.dataset.status=item.status.key;card.append(status);
      const special=dates.departurePricing(item.trip,item.range.originalLabel);
      const price=dates.displayPrice(item.trip,item.range.originalLabel);
      if(price && !item.trip.hidePrice)card.append(make('p','planner-muted',price+' / person'+(special?' · '+special.note:'')));
      if(current&&bookable){const select=button('Choose this departure','planner-enquiry');select.onclick=()=>{const input=doc.getElementById('dateSelect');if([...input.options].some(option=>option.value===item.range.originalLabel)){input.value=item.range.originalLabel;input.dispatchEvent(new Event('change',{bubbles:true}));focusAfterClose=input;host.close();}};card.append(select);}
      results.append(card);
     }
    }
    holidaysList.replaceChildren();
    if(monthHolidays.length){
     const list=make('ul');
     for(const item of monthHolidays)list.append(make('li','',Number(item.date.slice(-2))+' · '+item.name));
     holidaysList.append(make('h4','','Holidays this month'),list);
    }
    previous.disabled=month<=today().slice(0,7);
    const lastDeparture=data.at(-1)?.range.startKey.slice(0,7)||today().slice(0,7);
    const lastHoliday=holidays.at(-1)?.date.slice(0,7)||'';
    next.disabled=month>=(lastDeparture>lastHoliday?lastDeparture:lastHoliday);
    if(focusDay)table.querySelector(`[data-day="${selected}"]`)?.focus();
   }
   let monthMotion;
   const move=offset=>{
    const date=new Date(month+'-01T00:00:00Z');
    date.setUTCMonth(date.getUTCMonth()+offset);
    month=monthKey(date);
    render();
    monthMotion?.cancel();
    if(!win.matchMedia('(prefers-reduced-motion: reduce)').matches){
     monthMotion=table.animate(
      [{opacity:.45,transform:`translateX(${offset*6}px)`},{opacity:1,transform:'translateX(0)'}],
      {duration:180,easing:'ease-out'}
     );
    }
   };
   previous.onclick=()=>move(-1);next.onclick=()=>move(1);
   trigger.onclick=()=>{const chosen=current&&dates.parseTripDateRange(doc.getElementById('dateSelect')?.value);if(chosen){month=chosen.startKey.slice(0,7);selected=chosen.startKey;}render();trigger.setAttribute('aria-expanded','true');host.showModal();};
   win.addEventListener('pageshow',()=>{if(host.open)render();});render();
   if(win.HomepageSettings)win.HomepageSettings.load(win.fetch.bind(win)).then(config=>{
    holidays=config.calendarHolidays||[];
    tripPositions=new Map((config.tripDisplayOrder?.all||[]).map((id,index)=>[id,index]));
    render(host.open&&table.contains(doc.activeElement));
   });
  }
  if(win.TripDiscovery&&doc.body.classList.contains('homepage')){
   const featured=doc.getElementById('featured-trips-grid')?.closest('section'),reviews=doc.querySelector('.testimonials');
   const config=await win.HomepageSettings.load(win.fetch.bind(win));
   const explorer=(new URLSearchParams(win.location?.search).get('homePreview')||config.homeLayout)==='explorer';
   if(!explorer&&config.discovery.enabled&&featured){
    const section=make('section','planner-section trip-collections'),container=make('div','container');section.append(container);container.append(make('h2','','Find your next escape'));
    const rail=make('div','collection-grid');for(const item of collections(all,win.TripDiscovery)){
     const link=make('a','collection-card');const params=new URLSearchParams();if(item.when)params.set('when',item.when);if(item.experience)params.set('experience',item.experience);if(item.long)params.set('collection','long');link.href='trips.html?'+params;
     link.append(make('strong','',item.title),make('span','',item.subtitle),make('small','',`${item.trips.length} ${item.trips.length===1?'trip':'trips'} →`));rail.append(link);
    }container.append(rail);if(rail.childElementCount)featured.before(section);
   }
   const photoTrips=all.filter(trip=>trip.isActive!==false&&Array.isArray(trip.galleryImages)&&trip.galleryImages.some(path=>win.TripDiscovery.safeImage(path)));
   if(!explorer&&reviews&&photoTrips.length){
    const section=make('section','planner-section travel-moments'),container=make('div','container');section.append(container);container.append(make('h2','','Moments from our trips'),make('p','planner-muted','Explore photos from the trip galleries. Swipe to browse.'));
    const rail=make('div','moments-rail');rail.tabIndex=0;rail.setAttribute('aria-label','Trip photos; scroll to browse');
    for(const trip of photoTrips.slice(0,6)){
     const link=make('a','moment-card');link.href=win.TripLinks.detailUrl(trip.id);const image=make('img');image.alt=title(trip)+' trip gallery';image.loading='lazy';image.decoding='async';const path=trip.galleryImages.find(path=>win.TripDiscovery.safeImage(path));
     if(win.ResponsiveImages)win.ResponsiveImages.set(image,path,{sizes:'(max-width:767px) 72vw, 300px'});else image.src=path;
     image.addEventListener('error',()=>link.hidden=true,{once:true});link.append(image,make('span','',title(trip)));rail.append(link);
    }
    container.append(rail);reviews.before(section);
   }
   if(!explorer&&featured){const help=make('section','planner-section planner-help'),container=make('div','container');help.append(container);container.append(make('h2','','A trip that fits your plans'),make('p','planner-muted','Need help choosing, or planning for friends, family or your team?'),enquiryButton('Help me choose'),enquiryButton('Plan private group trip','','group'));featured.after(help);}
   // Keep bookable trips and their reviews together before secondary browsing.
   if(featured){
    const collections=doc.querySelector('.trip-collections'),moments=doc.querySelector('.travel-moments'),help=doc.querySelector('.planner-help');
    if(!explorer&&reviews)featured.after(reviews);
    if(collections)(reviews||featured).after(collections);
    if(moments)(collections||reviews||featured).after(moments);
    if(help)(moments||collections||reviews||featured).after(help);
   }
  }
  if(current){const controls=doc.querySelector('.quick-contact');controls?.append(enquiryButton('Request a callback',current.id),enquiryButton('Plan private group trip',current.id,'group'));}
  // One delegated handler survives catalogue filtering and card refreshes.
  let dialog,form,contextTrip='',contextType='callback',opener,busy=false;
  function setup(){
   dialog=make('dialog','planner-dialog');dialog.setAttribute('aria-labelledby','enquiry-heading');form=make('form');form.method='dialog';
   const heading=make('h2');heading.id='enquiry-heading';const top=make('div','enquiry-top'),dismiss=button('Close','planner-enquiry');dismiss.onclick=()=>{if(!busy)dialog.close();};top.append(heading,dismiss);const note=make('p','planner-muted','Share your preferences with our team. This is an enquiry, not a confirmed booking.');form.append(top,note);
   for(const [key,label,type,required] of [['name','Your name','text',true],['phone','Phone / WhatsApp number','tel',true],['trip','Trip or destination','text',false],['date','Preferred dates (optional)','text',false],['travellers','Number of travellers','number',true],['flexible','My dates are flexible','checkbox',false],['budget','Budget per person (₹, optional)','number',false],['notes','Anything else? (optional)','textarea',false]]){
    const wrapper=make('label','enquiry-field',label),input=make(type==='textarea'?'textarea':'input');input.name=key;if(type!=='textarea')input.type=type;input.required=required;
    if(type==='number'){input.min='1';input.max=key==='budget'?'9999999':'100';if(key!=='budget')input.value='1';}else input.maxLength=key==='notes'?1500:key==='phone'?25:200;
    if(key==='name')input.autocomplete='name';if(key==='phone')input.autocomplete='tel';if(type==='checkbox'){wrapper.classList.add('enquiry-check');wrapper.prepend(input);}else wrapper.append(input);form.append(wrapper);
   }
   const trap=make('input');trap.name='botcheck';trap.type='checkbox';trap.hidden=true;trap.tabIndex=-1;form.append(trap);
   const privacy=make('p','planner-muted','By sending, you agree that our team may contact you about this enquiry by phone or WhatsApp.');form.append(privacy);
   const status=make('p','enquiry-status');status.id='enquiry-status';status.setAttribute('role','status');
   const actions=make('div','enquiry-actions'),submit=make('button','btn btn-primary','Send enquiry');submit.type='submit';const close=button('Close','btn btn-secondary');close.onclick=()=>dialog.close();
   const fallback=make('a','planner-enquiry','Ask on WhatsApp instead');fallback.href='https://wa.me/917019235581';fallback.target='_blank';fallback.rel='noopener';actions.append(submit,close);form.append(status,actions,fallback);dialog.append(form);doc.body.append(dialog);
   dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});dialog.addEventListener('close',()=>opener?.focus());
   form.addEventListener('input',()=>{form.elements.date.disabled=form.elements.flexible.checked;try{fallback.href='https://wa.me/917019235581?text='+encodeURIComponent(enquiryPayload({...Object.fromEntries(new FormData(form)),type:contextType}).message);}catch{fallback.href='https://wa.me/917019235581';}});
   form.addEventListener('submit',async event=>{
    event.preventDefault();if(busy||!form.reportValidity()||trap.checked)return;let payload;try{payload=enquiryPayload({...Object.fromEntries(new FormData(form)),type:contextType});}catch(error){status.textContent=error.message;return;}
    busy=true;submit.disabled=true;close.disabled=true;submit.textContent='Sending…';status.textContent='Sending your enquiry…';
    try{const response=await win.fetch('https://api.web3forms.com/submit',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(15000)});const result=await response.json();if(!response.ok||result.success!==true)throw Error('delivery');
     status.textContent='Enquiry sent. Our team will contact you about your trip. Your booking is not confirmed.';submit.textContent='Enquiry sent';for(const input of form.querySelectorAll('input,textarea'))input.disabled=true;
    }catch{status.textContent='We could not confirm delivery. Your details are kept here. Please contact us on WhatsApp before sending again.';submit.textContent='Try sending again';submit.disabled=false;}
    finally{busy=false;close.disabled=false;}
   });
  }
  doc.addEventListener('click',event=>{
   const trigger=event.target.closest('[data-enquiry-trip]');if(!trigger)return;event.preventDefault();if(!dialog)setup();if(busy)return;
   opener=trigger;contextTrip=trigger.dataset.enquiryTrip||'';contextType=trigger.dataset.enquiryType==='group'?'group':'callback';const trip=all.find(item=>item.id===contextTrip);
   form.querySelector('a').href='https://wa.me/917019235581?text='+encodeURIComponent((contextType==='group'?'I would like to plan a private group trip':'Please help me choose a trip')+(trip?' · '+title(trip):''));
   form.reset();form.querySelectorAll('input,textarea').forEach(input=>input.disabled=false);const field=name=>form.elements.namedItem(name);
   field('trip').value=trip?title(trip):'';field('travellers').value=contextType==='group'?'6':doc.getElementById('peopleCount')?.value||'1';field('date').value=trigger.dataset.enquiryDate||(trip&&current?.id===trip.id?doc.getElementById('dateSelect')?.value||'':'');
   for(const key of ['flexible','budget']){const input=field(key);input.disabled=contextType!=='group';input.closest('label').hidden=input.disabled;}dialog.querySelector('h2').textContent=contextType==='group'?'Plan private group trip':'Request a callback';dialog.querySelector('#enquiry-status').textContent='';const submit=form.querySelector('[type="submit"]');submit.disabled=false;submit.textContent='Send enquiry';dialog.showModal();field('name').focus();
  });
 }
 return {entries,collections,enquiryPayload,init};
}));
