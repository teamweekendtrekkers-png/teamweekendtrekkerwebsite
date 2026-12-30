(() => {
 'use strict';
 const preview=new URLSearchParams(location.search).get('homePreview');
 const q=s=>document.querySelector(s);
 function track(name,id){
   if(!preview)window.TwtJourney?.track('home_'+name,id);
 }
 function metrics(layout){
   if(window.TwtJourney)track(layout);else addEventListener('load',()=>track(layout),{once:true});
   document.addEventListener('click',e=>{
     const card=e.target.closest('[data-trip-id]');
     const zone=e.target.closest('[data-home-zone]')?.dataset.homeZone;
     if(card)track('card',card.dataset.tripId);
     if(e.target.closest('.hero-search,#heroSearchResults'))track('search');
     else if(zone&&e.target.closest('button,a,[data-trip-id]'))track(zone,card?.dataset.tripId);
   },true);
   function depth(){
     const ratio=(scrollY+innerHeight)/document.documentElement.scrollHeight;
     if(ratio>=.5)track('half');
     if(ratio>=.9){track('end');removeEventListener('scroll',depth);}
   }
   addEventListener('scroll',depth,{passive:true});
 }

 const constrained=()=>navigator.connection?.saveData||['slow-2g','2g','3g'].includes(navigator.connection?.effectiveType);
 const layoutFor=cfg=>['classic','explorer'].includes(preview)?preview:(cfg.homeLayout||'classic');
 let assets;
 function requestAssets(){
   if(!assets)assets=Promise.all(['css/explorer.css?v=106','js/explorer.js?v=108'].map(path=>new Promise(resolve=>{
     if(path.startsWith('css/')&&q('#explorer-first-style'))return resolve(true);
     const css=path.startsWith('css/');
     const el=document.createElement(css?'link':'script');
     el.onload=()=>resolve(true);el.onerror=()=>resolve(false);
     if(css){el.rel='stylesheet';el.href=path;}else el.src=path;
     document.head.append(el);
   }))).then(result=>result.every(Boolean));
   return assets;
 }
 const embedded=q('#homepage-initial-config');
 if(embedded)try{if(layoutFor(JSON.parse(embedded.textContent))==='explorer')requestAssets();}catch{}
 async function mount(cfg,trips){
   const sections={stories:q('#story-highlights'),trust:q('#hero-trust'),trips:q('.explore-destinations'),
     batches:q('#upcoming-batches'),reviews:q('.testimonials'),steps:q('.how-it-works'),why:q('.why-choose-us'),contact:q('.cta-section')};
   q('.hero').dataset.homeZone='banner';
   for(const [key,el] of Object.entries(sections))if(el)el.dataset.homeZone=key;

   if(layoutFor(cfg)==='explorer'&&await requestAssets()&&window.renderExplorer){
     window.renderExplorer(cfg,trips,sections,preview,constrained);
     metrics('explorer');
   }else metrics('classic');
 }
 window.HomeDesigner={mount,layoutFor,constrained};
})();
