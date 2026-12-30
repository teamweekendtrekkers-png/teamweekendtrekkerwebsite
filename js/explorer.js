(() => {
 'use strict';
 const q=s=>document.querySelector(s);
 const make=(tag,cls,text)=>{
   const el=document.createElement(tag);el.className=cls;
   if(text)el.textContent=text;
   return el;
 };
 function link(text,href){
   const el=make('a','',text);el.href=href;return el;
 }
 function poster(t){
   const img=make('img','');img.alt='';img.loading='lazy';
   img.dataset.poster=TripDiscovery.imagePath(t);
   return img;
 }
 function rail(title,url){
   const section=make('section','ex-section'),inner=make('div','container'),head=make('div','ex-head');
   const row=make('div','ex-row');
   head.append(make('h2','',title));
   if(url)head.append(link('View all →','trips.html?'+url));
   for(const [dir,word] of [[-1,'Previous'],[1,'Next']]){
     const b=make('button','ex-arrow',dir<0?'‹':'›');
     b.setAttribute('aria-label',word+' '+title);
     b.onclick=()=>row.scrollBy({left:dir*((row.firstElementChild?.offsetWidth||0)+16),behavior:'smooth'});
     head.append(b);
   }
   inner.append(head,row);section.append(inner);
   return {section,row};
 }
 function banner(cfg,x,picks,constrained){
   const hero=q('.hero'),content=q('.hero-content');
   const quick=make('nav','ex-quick');quick.setAttribute('aria-label','Find departures');
   for(const [label,query] of [['This weekend','when=weekend'],['Long weekends','collection=long'],['All trips','']])
     quick.append(link(label,'trips.html'+(query?'?weekend-trips=1&'+query:'')));
   if(x.quickLinks!==false)content.append(quick);
   const image=hero.querySelector('img.ex-bg')||make('img','ex-bg');image.alt='';image.fetchPriority='high';
   const mobile=matchMedia('(max-width:767px)');
   const motion=matchMedia('(prefers-reduced-motion: reduce)');
   const toggle=make('button','ex-pause');
   let i=0,paused=false,timer,inView=true;
   // Reuse the same responsive URLs as the cards, including cached AVIFs.
   function show(path){
     const manifest=window.IMAGE_MANIFEST?.[path];
     const size=mobile.matches?640:innerWidth<=1440?960:1600;
     const avif=manifest?.avif?.find(item=>item.width>=size);
     const fallback=ResponsiveImages.source(path,size);
     const src=avif?.path||fallback;
     if(image.dataset.selected===src)return;
     image.dataset.selected=src;
     image.onerror=()=>{image.onerror=null;if(src!==fallback)image.src=fallback;};
     image.src=src;
   }
   function render(){
     clearTimeout(timer);
     const covers=[ResponsiveImages.deviceImage?.(cfg.hero.deviceImages,window)||
       (mobile.matches&&cfg.presentation.heroMobileImage)||cfg.hero.backgroundImage,
       ...cfg.presentation.heroSlides,...picks.map(t=>ResponsiveImages.deviceImage?.(t,window)||TripDiscovery.imagePath(t))].filter(Boolean);
     i%=covers.length||1;
     image.style.objectPosition=mobile.matches?cfg.presentation.heroMobileFocalPoint:cfg.presentation.heroFocalPoint;
     if(covers.length)show(covers[i]);
     toggle.hidden=constrained()||motion.matches||x.motion===false||!cfg.presentation.animationsEnabled||covers.length<2;
     toggle.textContent=paused?'▶':'Ⅱ';
     toggle.setAttribute('aria-label',(paused?'Play':'Pause')+' homepage banner');
     if(!toggle.hidden&&!paused&&inView&&!document.hidden)timer=setTimeout(()=>{i++;render();},1000*Math.min(15,Math.max(2,Number(x.bannerSeconds)||3)));
   }
   toggle.onclick=()=>{paused=!paused;render();};
   if(!image.isConnected)hero.prepend(image);hero.append(toggle);
   if(window.IntersectionObserver)new IntersectionObserver(([entry])=>{
     if(inView!==entry.isIntersecting){inView=entry.isIntersecting;render();}
   }).observe(hero);
   let limited=constrained();
   navigator.connection?.addEventListener?.('change',()=>{
     if(limited!==constrained()){limited=constrained();render();}
   });
   addEventListener('resize',render);document.addEventListener('visibilitychange',render);
   motion.addEventListener('change',render);render();
 }
 function enhanceCards(root){
   for(const card of root.querySelectorAll('.trip-card[data-trip-id]')){
     if(card.querySelector('.ex-duration'))continue;
     const box=card.querySelector('.trip-image');
     const d=card.querySelector('.trip-meta span');
     if(d)box.append(make('span','ex-duration',d.textContent.trim()));
     if(!card.classList.contains('trip-inactive')){
       const save=make('button','save-choice ex-save','Save');
       save.dataset.saveTrip=card.dataset.tripId;save.setAttribute('aria-label','Save '+card.querySelector('h3').textContent);
       save.setAttribute('aria-pressed','false');box.append(save);
     }
   }
 }

 // Keep the collection footprint while deferring cards, media and event handlers.
 function near(row,render){
   if(!window.IntersectionObserver){render();return;}
   row.classList.add('ex-pending');
   const observer=new IntersectionObserver(entries=>{
     if(!entries.some(entry=>entry.isIntersecting))return;
     observer.disconnect();row.classList.remove('ex-pending');render();
     document.dispatchEvent(new Event('homepage-cards-ready'));
   },{rootMargin:'200px 0px'});
   observer.observe(row);
 }
 window.renderExplorer=function(cfg,trips,sections,preview,constrained){
   let x=cfg.explorer||{};
   if(['classic','explorer'].includes(preview)){

     try{
       const bytes=Uint8Array.from(atob(location.hash.slice(1).replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
       const obj=JSON.parse(new TextDecoder().decode(bytes));if(obj&&typeof obj==='object')x=obj;
     }catch{}
   }
   const today=new Date(),D=TripDiscovery;
   const active=D.sortTrips(D.filterTrips(trips,{},today),today,'next');
   const ids=Array.isArray(x.featured)?x.featured:[];
   const picks=ids.map(id=>active.find(t=>t.id===id)).filter(Boolean);
   const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Kolkata'}).format(today);
   const promo=(!x.start||day>=x.start)&&(!x.end||day<=x.end);
   const promotions=promo?picks:[];
   document.body.classList.add('explorer');
   document.body.classList.toggle('ex-compact',x.compact!==false);
   if(['#087F73','#163F35','#994316','#26577C'].includes(x.accent))document.body.style.setProperty('--ex',x.accent);
   if(!constrained()&&x.motion!==false&&cfg.presentation.animationsEnabled)document.body.classList.add('ex-motion');
   banner(cfg,x,promotions.length?promotions:active.filter(t=>t.featured||t.isFeatured).slice(0,3),constrained);
   const menu=q('.nav-menu');
   if(menu){
     const li=make('li','ex-calendar-item'),open=make('button','ex-calendar','Calendar');
     open.setAttribute('aria-haspopup','dialog');
     open.onclick=()=>{
       const dialog=q('#departure-calendar');
       if(!dialog)return;
       dialog.addEventListener('close',()=>open.focus(),{once:true});
       q('.floating-calendar')?.click();
     };
     li.append(open);menu.children[1]?.after(li);
   }
   const trust=sections.trust;
   trust.hidden=false;
   if(!cfg.sections.reviews.enabled)for(const el of trust.children)el.hidden=true;
   trust.append(make('span','','Bengaluru pickups'),make('span','','Group travel'),make('span','','UPI payments'));
   const title=(key,fallback)=>typeof x.titles?.[key]==='string'&&x.titles[key].trim()||fallback;
   const grid=q('#featured-trips-grid');
   enhanceCards(grid);
   new MutationObserver(()=>{enhanceCards(grid);document.dispatchEvent(new Event('homepage-cards-ready'));}).observe(grid,{childList:true});

   const holidays=cfg.calendarHolidays||[];
   const holidayTrips=D.filterTrips(active,{collection:'long'},today).filter(t=>
     TripDateUtils.getUpcomingDateRanges(t,today).some(r=>Array.isArray(holidays)&&holidays.some(h=>h.date>=r.startKey&&h.date<=r.endKey)));
   const durations=[['special','Special departures',promotions,''],['two','2 Days / 1 Night',D.filterTrips(active,{duration:'2d-1n'},today),'duration=2d-1n'],
     ['three','3 Days / 2 Nights',D.filterTrips(active,{duration:'3d-2n'},today),'duration=3d-2n'],
     ['long','Long weekends',D.filterTrips(active,{collection:'long'},today),'collection=long']];
   const hidden=new Set(Array.isArray(x.hidden)?x.hidden:[]);
   for(const [key,name,list,url] of durations){
     if(hidden.has(key)||!list.length)continue;
     const shown=key==='long'&&holidayTrips.length?holidayTrips:list;
     if(!shown.length)continue;
     if(key==='long'&&sections.three&&shown.length===durations[2][2].length&&shown.every(t=>durations[2][2].includes(t))){
       const {section,row}=rail(title(key,name),url);
       row.classList.add('ex-tiles');
       for(const t of shown){
         const a=link('',TripLinks.detailUrl(t.id));
         a.append(poster(t),make('span','',D.displayTitle(t)));row.append(a);
       }
       sections.long=section;continue;
     }
     const {section,row}=rail(title(key,name),url);
     near(row,()=>{
     row.innerHTML=shown.map(t=>D.renderCard(t,today,{enhanced:true,compact:x.compact!==false,photo:{sizes:'320px',deferred:true,preferAvif:true,defaultImage:D.imagePath(t)}})).join('');
     D.attachImageFallbacks(row);enhanceCards(row);ResponsiveImages.observeDeferred(row);
     });
     
     sections[key]=section;
   }
   for(const [k,label] of [['categories','Explore by experience'],['videos','Traveller films']]){
     if(hidden.has(k))continue;
     const {section,row}=rail(title(k,label));row.classList.add('ex-tiles');
     if(k==='categories'){
       for(const [type,name] of Object.entries(D.experiences)){
         const t=active.find(t=>D.experiencesFor(t).includes(type));if(!t)continue;
         const a=link('','trips.html?experience='+type);a.append(poster(t),make('span','',name));row.append(a);
       }
     }else for(const t of active){
       for(const value of [t.videoUrl,...String(t.moreVideos||'').split(/\s+/)]){
         let url;try{url=new URL(value);}catch{continue;}
         if(url.protocol!=='https:'||!/^((www\.|m\.)?(youtube\.com|instagram\.com)|youtu\.be)$/.test(url.hostname))continue;
         const a=link('',url.href);a.target='_blank';a.rel='noopener noreferrer';
         a.append(poster(t),make('span','','▶ '+D.displayTitle(t)));row.append(a);
       }
     }
     if(row.childElementCount)sections[k]=section;
   }
   const order=['stories','trust','trips','two','three','long','categories','special','videos','batches','reviews','steps','why','contact'];
   const footer=q('footer');
   for(const key of new Set([...(Array.isArray(x.order)?x.order:[]),...order])){
     if(!order.includes(key)||!sections[key])continue;
     const el=sections[key];el.dataset.homeZone=key;
     if(hidden.has(key))el.classList.add('ex-hide');
     const heading=el.querySelector('h2');
     if(heading&&heading.firstChild?.nodeType===3)heading.firstChild.textContent=title(key,key==='trips'?'Upcoming departures':heading.firstChild.textContent);
     const tiles=el.querySelector('.ex-tiles');
     if(tiles)near(tiles,()=>{
       for(const img of tiles.querySelectorAll('[data-poster]'))ResponsiveImages.set(img,img.dataset.poster,{sizes:'200px',avif:true});
     });
     footer.before(el);
   }
   document.dispatchEvent(new Event('homepage-cards-ready'));
 };
})();
