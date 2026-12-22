// Keep the site's original booking controls, gallery and itinerary listeners.
(() => {
  'use strict';
  const find = s => document.querySelector(s);
  function make(tag, cls, text) {
    const el = document.createElement(tag);
    el.className = cls;
    if (text) el.textContent = text;
    return el;
  }
  function action(label, fn) {
    const button = make('button','film-action',label);
    button.type = 'button';
    button.addEventListener('click',fn);
    return button;
  }
  function youtube(value) {
    try {
      const url=new URL(value);
      if(url.protocol!=='https:' || url.port || url.username || url.password)return '';
      const parts=url.pathname.split('/').filter(Boolean);
      const id=url.hostname==='youtu.be'?parts[0]:
        ['youtube.com','www.youtube.com','m.youtube.com'].includes(url.hostname)?
          (url.pathname==='/watch'?url.searchParams.get('v'):['shorts','embed'].includes(parts[0])?parts[1]:''):'';
      return /^[\w-]{11}$/.test(id||'')?id:'';
    } catch {return '';}
  }

  function gallery(trip,cinema) {
    const wrap=find('#tripHeroGallery .gallery-wrapper'),main=find('.gallery-main');
    const photos=window.allGalleryImages||[];
    const videos=[...new Set([trip.videoUrl,...String(trip.moreVideos||'').split(' ')].map(youtube).filter(Boolean))];
    const video=find('#tripVideo');
    if(!videos.length&&!cinema)return;
    if(video && youtube(trip.videoUrl))video.hidden=true;
    const stage=make('div','film-stage'),grid=make('div','film-grid');
    wrap.before(stage);stage.append(grid);grid.append(wrap);
    if(cinema&&photos.length>1){
      const aside=make('div','film-tiles');
      for(let i=1;i<Math.min(3,photos.length);i++){
        const tile=action('',()=>{if(videos.length)go(items.findIndex(item=>item.photo===i));openLightbox(i);});
        const img=make('img','');img.alt='View photo '+(i+1);
        ResponsiveImages.set(img,photos[i],{sizes:'(max-width:740px) 1px,32vw',avif:true});
        tile.append(img);
        if(i===Math.min(2,photos.length-1))tile.append(make('span','','View all photos'));
        aside.append(tile);
      }
      grid.append(aside);
    }
    if(!videos.length)return;
    const items=photos.map((path,photo)=>({path,photo}));
    const positions=String(trip.videoPositions||'').split(',').map(Number);
    const posters=String(trip.videoPosters||'').split(',');
    videos.forEach((id,i)=>{
      const pos=Number.isInteger(positions[i])&&positions[i]>=0?positions[i]:i;
      const path=photos.find(p=>p===posters[i]);
      items.splice(Math.min(pos,items.length),0,{id,path});
    });
    const rail=make('div','media-strip'),bar=make('div','media-nav');
    const previous=action('‹',()=>step(-1)),next=action('›',()=>step(1));
    previous.setAttribute('aria-label','Previous photo or video');
    next.setAttribute('aria-label','Next photo or video');
    const all=action('View all photos',()=>{go(items.findIndex(item=>item.photo===0));openLightbox(0);});
    const fallback=make('a','media-fallback','Watch on YouTube ↗');
    fallback.target='_blank';fallback.rel='noopener noreferrer';fallback.hidden=true;
    rail.setAttribute('aria-label','Choose a photo or video');
    bar.append(previous,rail,next);
    const count=make('span','media-count');
    const links=make('div','media-links');links.append(count,all,fallback);
    stage.append(bar,links);
    let current=0,player,watchdog,ping,playing=false;
    const failed=new Set();
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches||navigator.connection?.saveData;
    function clear(){clearInterval(ping);clearTimeout(watchdog);}
    function mark(name){window.TwtJourney?.track(name,getTripFromURL());}
    function fail(){
      const item=items[current];
      if(!item.id)return;
      failed.add(item.id);
      fallback.href='https://www.youtube.com/watch?v='+item.id;
      go(Math.max(0,items.findIndex(x=>x.photo===0)));
      fallback.hidden=false;
    }
    function go(index,automatic=false){
      if(index<0||!items[index])return;
      clear();player?.remove();player=null;playing=false;fallback.hidden=true;
      current=index;
      const item=items[index];
      count.textContent=(index+1)+' / '+items.length+' · '+photos.length+' photos · '+videos.length+(videos.length===1?' video':' videos');
      const thumb=rail.children[index];
      for(const el of rail.children)el.setAttribute('aria-pressed',String(el===thumb));
      rail.scrollLeft=thumb.offsetLeft-(rail.clientWidth-thumb.clientWidth)/2;
      main.hidden=false;
      stage.classList.toggle('playing',!!item.id);
      stage.classList.toggle('buffering',!!item.id);
      if(!item.id){
        main._showPhoto(item.photo);
        return;
      }
      player=make('iframe','film-player');
      player.title='Trip film on YouTube';player.allowFullscreen=true;
      player.allow='autoplay; encrypted-media; picture-in-picture; fullscreen';
      player.referrerPolicy='strict-origin-when-cross-origin';
      player.src='https://www.youtube-nocookie.com/embed/'+item.id+
        '?enablejsapi=1&autoplay=1&playsinline=1&rel=0&mute='+(automatic?'1':'0')+'&origin='+encodeURIComponent(location.origin);
      wrap.append(player);
      ping=setInterval(()=>player?.contentWindow?.postMessage(JSON.stringify({event:'listening',id:1,channel:'widget'}),'https://www.youtube-nocookie.com'),350);
      watchdog=setTimeout(fail,9000);
    }
    function step(delta,auto=false){
      for(let i=1;i<=items.length;i++){
        const target=(current+delta*i+items.length)%items.length;
        const id=items[target].id;
        if(auto&&id&&(failed.has(id)||reduced||trip.galleryPlayback!=='muted'))continue;
        go(target,auto);return;
      }
    }
    window.addEventListener('message',event=>{
      if(!player||event.source!==player.contentWindow||event.origin!=='https://www.youtube-nocookie.com')return;
      let data;try{data=JSON.parse(event.data);}catch{return;}
      const info=data?.info;
      if(data?.event==='onError'||info?.errorCode>0){fail();return;}
      if(data?.event==='onReady'||info?.playerState===1){
        clear();stage.classList.remove('buffering');main.hidden=true;
      }
      if(info?.playerState===1){playing=true;mark('film_play');}
      if(playing&&info?.playerState===2)mark('film_pause');
      if(playing&&info?.duration>0&&info.currentTime>=0){
        for(const n of [25,50,75])if(info.currentTime/info.duration>=n/100)mark('film_'+n);
      }
      if(playing&&info?.playerState===0){
        mark('film_complete');step(1,true);
      }
    });
    document.addEventListener('fullscreenchange',()=>{if(player&&document.fullscreenElement===player)mark('film_fullscreen');});
    for(const [i,item] of items.entries()){
      const button=action('',()=>go(i)),img=make('img','');
      button.setAttribute('aria-label',item.id?'Play trip video '+(videos.indexOf(item.id)+1):'Show photo '+(item.photo+1));
      img.alt='';img.loading='lazy';
      if(item.path)ResponsiveImages.set(img,item.path,{sizes:'76px',avif:true});
      else img.src='https://i.ytimg.com/vi/'+item.id+'/mqdefault.jpg';
      button.append(img);
      if(item.id)button.append(make('span','','▶ Video'));
      rail.append(button);
    }
    main._mediaStep=step;
    bar.addEventListener('keydown',e=>{
      if(['ArrowLeft','ArrowRight'].includes(e.key)){
        e.preventDefault();step(e.key==='ArrowLeft'?-1:1);rail.children[current].focus({preventScroll:true});
      }
    });
    const first=items.findIndex(item=>item.photo===0);
    go(!reduced&&trip.galleryPlayback==='muted'&&!location.hash?0:first,true);
  }
  function arrange(trip, config) {
    const host = find('.trip-main');
    const sections = {
      about:find('[data-trip-section="about"]'), highlights:find('[data-trip-section="highlights"]'),
      itinerary:find('#tripItinerary'), includes:find('#tripIncludes'), pickup:find('#tripPickup'),
      carry:find('#thingsToCarryGrid')?.closest('details'), suitable:find('#suitableForGrid')?.closest('details'),
      policy:find('#tripCancellation'), guidelines:find('#guidelinesGrid')?.closest('details'),
      faq:find('#faqAccordion')?.closest('details'), custom:find('#customTripSections'),
      reviews:make('section','film-reviews'),related:make('section','film-related')
    };
    const reviews = config?.sections?.reviews;
    if (reviews?.enabled) {
      const box = sections.reviews;
      box.append(make('h2','','Traveller reviews · Team Weekend Trekkers'));
      if(reviews.source === 'manual') {
        for(const review of HomepageSections.visibleItems(reviews).slice(0,2)) {
          const quote = make('blockquote','',review.text);
          quote.append(make('strong','',review.name));
          box.append(quote);
        }
      }
      if(reviews.googleMapsUrl && HomepageSections.safeGoogleMapsUrl(reviews.googleMapsUrl)) {
        const more = make('a','','Read Google reviews ↗');
        more.href = reviews.googleMapsUrl;
        box.append(more);
      }
      if (box.children.length < 2) box.hidden = true;
    } else sections.reviews.hidden = true;
    const nearby = Object.values(tripsData).filter(t => t !== trip && t.isActive !== false &&
      TripDateUtils.getUpcomingDateRanges(t).length).sort((a,b)=>Number(b.duration===trip.duration)-Number(a.duration===trip.duration));
    if (nearby.length) {
      sections.related.append(make('h2','','More trips from Bengaluru'));
      for (const t of nearby.slice(0,3)) {
        const key = Object.keys(tripsData).find(k=>tripsData[k]===t);
        const a = make('a','',TripText.plain(t.title));
        a.href = TripLinks.detailUrl(key);
        const img = make('img','');
        img.alt = '';
        ResponsiveImages.set(img,t.image,{sizes:'90px',avif:true});
        a.prepend(img);
        sections.related.append(a);
      }
    } else sections.related.hidden = true;
    const done = new Set();
    for(const entry of [...String(trip.pageSections || '').split(','),...Object.keys(sections)]) {
      const key = entry.replace(/^!/,'');
      if(!Object.hasOwn(sections,key) || !sections[key] || done.has(key)) continue;
      done.add(key);
      const node = sections[key];
      if(entry.startsWith('!')) {
        node.classList.add('film-off');
        if(node.id) find('#tripSectionLinks a[href$="#'+node.id+'"]')?.classList.add('film-off');
      }
      host.append(node);
    }
    if(sections.highlights?.classList.contains('film-off')) find('#tripHighlightsOverview')?.classList.add('film-off');
    for (const [key,node] of Object.entries(sections)) {
      if (node?.classList.contains('film-off') && ['pickup','policy','includes'].includes(key)) {
        const selector = {pickup:'.booking-pickup-link',policy:'.booking-policy-link',includes:'.booking-package-link'}[key];
        find(selector)?.classList.add('film-off');
      }
    }
    for(const node of [sections.policy,sections.guidelines,sections.faq]) {
      if(node && !node.contains(document.querySelector(':target'))) node.open=false;
    }
  }
  document.addEventListener('DOMContentLoaded', async () => {
    const trip = tripsData[getTripFromURL()];
    if(!trip)return;
    const settings = HomepageSettings.load(window.fetch.bind(window));
    const cinema=(trip.pageLayout || (await settings).tripPageLayout) === 'cinematic';
    document.body.dataset.layout=cinema?'cinematic':'classic';
    gallery(trip,cinema);
    window.TwtJourney?.track(cinema?'layout_cinematic':'layout_classic',getTripFromURL());
    if(!cinema)return;
    document.body.classList.add('cinematic');
    const about=find('[data-trip-section="about"]');
    if(about && !location.hash)about.open=false;
    const summary=about?.querySelector('summary');
    if(summary)summary.append(make('span','read-toggle'));
    const compare=find('.fare-compare');
    if(compare&&!compare.hidden){
      compare.open=true;
      compare.querySelector('summary').textContent='Choose a departure';
      const group=find('#dateSelect').closest('.form-group');
      if(group&&!group.contains(compare))group.before(compare);
    }
    const mobile = find('.mobile-booking-section');
    arrange(trip, await settings);
    if (mobile) find('.film-reviews').before(mobile);
  });
})();
