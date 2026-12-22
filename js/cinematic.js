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
  function gallery(trip) {
    const wrap = find('#tripHeroGallery .gallery-wrapper');
    const photos = window.allGalleryImages || [];
    const main = wrap.querySelector('.gallery-main');
    const stage = make('div','film-stage');
    const video = find('#tripVideo');
    const link = video?.querySelector('a');
    const id = video && !video.hidden && link?.hostname === 'www.youtube.com'
      ? new URL(link.href).searchParams.get('v') : '';
    wrap.before(stage);
    const grid = make('div','film-grid');
    stage.append(grid);
    grid.append(wrap);
    const controls = make('div','film-options');
    stage.append(controls);
    let player, handshake, timeout;
    function stopWaiting() {
      clearInterval(handshake);
      clearTimeout(timeout);
    }
    window.addEventListener('message', event => {
      if (!player || event.source !== player.contentWindow || event.origin !== 'https://www.youtube-nocookie.com') return;
      let data;
      try { data = JSON.parse(event.data); } catch { return; }
      if (data?.event === 'onError') {
        showPhotos();
        link.classList.add('film-retry');
        return;
      }
      if (data?.event === 'onReady' || data?.info?.playerState === 1) {
        stopWaiting();
        stage.classList.remove('buffering');
        main.hidden = true;
      }
    });
    const showPhotos = () => {
      stopWaiting();
      stage.classList.remove('buffering');
      player?.remove();
      player = null;
      main.hidden = false;
      main._slideshow?.reset();
      stage.classList.remove('playing');
    };
    const showVideo = muted => {
      if (player && muted) return;
      showPhotos();
      player = make('iframe','film-player');
      player.title = 'Trip film on YouTube';
      player.allowFullscreen = true;
      player.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      player.referrerPolicy = 'strict-origin-when-cross-origin';
      player.src = 'https://www.youtube-nocookie.com/embed/' + id +
        '?autoplay=1&playsinline=1&rel=0&mute=' + (muted ? '1&loop=1&playlist=' + id : '0');
      player.src += '&enablejsapi=1&origin=' + encodeURIComponent(location.origin);
      stage.classList.add('playing','buffering');
      wrap.append(player);
      handshake = setInterval(() => player?.contentWindow?.postMessage(JSON.stringify({
        event:'listening',id:1,channel:'widget'
      }), 'https://www.youtube-nocookie.com'),350);
      timeout = setTimeout(() => {
        showPhotos();
        link.classList.add('film-retry');
      },8000);
    };
    if (id && /^[\w-]{11}$/.test(id)) {
      video.hidden = true;
      controls.append(action('▶ Watch trip film', () => showVideo(false)));
      if (trip.galleryPlayback === 'muted' && !matchMedia('(prefers-reduced-motion: reduce)').matches &&
          !navigator.connection?.saveData && !location.hash) showVideo(true);
    }
    if (video && link?.hasAttribute('href') && (id || !video.hidden)) {
      link.className = 'film-external';
      controls.append(link);
      video.hidden = true;
    }
    const all = action('Photos · ' + photos.length, () => {
      if (player) showPhotos();
      else openLightbox(0);
    });
    all.classList.add('show-photos');
    controls.querySelector('button')?.classList.add('show-film');
    controls.prepend(all);
    if (!id) all.remove();
    if (link && !id && link.hasAttribute('href')) link.classList.add('film-retry');
    if (photos.length > 1) {
      const aside = make('div','film-tiles');
      for (let i=1;i<Math.min(3,photos.length);i++) {
        const tile = action('', () => {showPhotos();openLightbox(i);});
        const img = make('img','');
        img.alt = 'View photo ' + (i+1);
        ResponsiveImages.set(img, photos[i], {sizes:'(max-width: 740px) 1px, 32vw', avif:true});
        tile.append(img);
        if(i === Math.min(2,photos.length-1)) tile.append(make('span','','View all '+photos.length+' photos'));
        aside.append(tile);
      }
      grid.append(aside);
    }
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
    if(!trip || trip.pageLayout === 'classic') return;
    const settings = HomepageSettings.load(window.fetch.bind(window));
    if((trip.pageLayout || (await settings).tripPageLayout) !== 'cinematic') return;
    document.body.classList.add('cinematic');
    gallery(trip);
    const mobile = find('.mobile-booking-section');
    arrange(trip, await settings);
    if (mobile) find('.film-reviews').before(mobile);
  });
})();
