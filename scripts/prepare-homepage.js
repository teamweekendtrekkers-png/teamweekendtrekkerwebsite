'use strict';
const fs=require('node:fs'),path=require('node:path');
const {normalize,safeImage}=require('../js/homepage-settings');
// Use the same visibility and sort rules as Explore Destinations.
function firstCard(root,config){
 if(!fs.existsSync(path.join(root,'js/trips-data.js')))return '';
 const {readTripsData}=require('./generate-trip-pages');
 const {visibleTrips}=require('../js/homepage-settings');
 const {sortTrips}=require('../js/trip-discovery');
 const now=new Date();
 const trips=Object.entries(readTripsData(root)).map(([id,trip])=>({...trip,id}));
 const [first]=sortTrips(visibleTrips(trips,config,now),now,config.exploreDefaultSort==='manager'?'manager':'next','',config.tripDisplayOrder?.explore||[]);
 return first;
}
function firstPhotoVariants(src,manifest){
 const record=manifest[src];
 // AVIF derivatives already ship with Pages. Use them for the first photo only.
 return (record?.avif?.length?record.avif:record?.webp||[]).filter(v=>Number.isInteger(v.width)&&v.width>0);
}
function firstCardHints(first,manifest){
 const {escapeHtml}=require('./generate-trip-pages');
 const {imagePath}=require('../js/trip-discovery');
 if(!first)return '';
 return [['SmallPhone','(width < 390px)'],['LargePhone','(390px <= width < 768px)']].map(([slot,media])=>{
  const src=first['cardCover'+slot]||first['cover'+slot]||imagePath(first);
  const variants=firstPhotoVariants(src,manifest);
  if(!variants.length)return '';
  const srcset=variants.map(v=>escapeHtml(v.cdn||v.path)+' '+v.width+'w').join(', ');
  return '<link rel="preload" as="image" '+(variants[0].path.endsWith('.avif')?'type="image/avif" ':'')+'imagesrcset="'+srcset+'" imagesizes="calc(88vw - 25px)" media="'+media+'" fetchpriority="high">';
 }).join('\n');
}
// Only embed a single small, shared phone photo. Keep distinct crops and
// larger files on the normal responsive preload path.
function phonePreview(root,first,manifest){
 if(!first)return '';
 const {imagePath}=require('../js/trip-discovery');
 const [small,large]=['SmallPhone','LargePhone'].map(slot=>first['cardCover'+slot]||first['cover'+slot]||imagePath(first));
 if(small!==large)return '';
 const file=manifest[small]?.avif?.find(v=>v.width===640)?.path;
 if(!/^images\/optimized\/[\w-]+\.avif$/.test(file||''))return '';
 const location=path.join(root,file);
 if(!fs.existsSync(location)||fs.statSync(location).size>40960)return '';
 return 'data:image/avif;base64,'+fs.readFileSync(location).toString('base64');
}
function primeHomepage(html,config,manifest,first,preview=''){
 const {escapeHtml:esc}=require('./generate-trip-pages');
 const photos=require('../js/responsive-images').withManifest(manifest);
 const {storyHighlights:stories,sections:{reviews}}=config;
 if(stories.enabled && stories.items.length){
  const links=stories.items.map(({name,image,url,deviceImages})=>{
   const sources=photos.deviceSources(deviceImages,{sizes:'56px'});
   const img='<img width="56" height="56" fetchpriority="low" loading="lazy" decoding="async" alt="" src="'+esc(photos.source(image,192))+'">';
   return '<a target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">'+(sources?'<picture>'+sources+img+'</picture>':img)+'<span>'+esc(name)+'</span></a>';
  });
  html=html.replace(/(<nav id="story-highlights"[^>]*?) hidden><\/nav>/,(_,tag)=>tag+'>'+links.join('')+'</nav>');
 }
 if(reviews.enabled){
  html=html.replace('class="hero-trust" hidden','class="hero-trust"')
   .replace('id="hero-trust-rating">',()=> 'id="hero-trust-rating">⭐ '+esc(reviews.rating)+'/5 on Google')
   .replace('id="hero-trust-link"',()=> 'id="hero-trust-link" href="'+esc(reviews.googleMapsUrl)+'"');
 }
 if(first){
  // Render only stable information. Live dates and prices still come from the browser.
  const {imagePath}=require('../js/trip-discovery');
  const sizes='(max-width: 767px) calc(88vw - 25px), (max-width: 1000px) calc(50vw - 34px), (max-width: 1279px) calc(33.33vw - 30px), min(380px, 25vw - 23px)';
  const avif=preview?'<source type="image/avif" media="(max-width: 767px)" srcset="'+preview+'">':['SmallPhone','LargePhone'].map((slot,i)=>{
   const src=first['cardCover'+slot]||first['cover'+slot]||imagePath(first);
   if(!manifest[src]?.avif?.length)return '';
   const candidates=firstPhotoVariants(src,manifest).map(v=>esc(v.path)+' '+v.width+'w').join(', ');
   return '<source type="image/avif" media="'+(i?'(390px &lt;= width &lt; 768px)':'(width &lt; 390px)')+'" sizes="'+sizes+'" srcset="'+candidates+'">';
  }).join('');
  const sources=avif+photos.deviceSources(first,{placement:'card',sizes});
  const priority=config.homeLayout==='explorer'?'low':'high';
  const image='<img '+photos.attributes(imagePath(first),first.cardFocalPoint,{sizes})+' fetchpriority="'+priority+'" decoding="async" alt="">';
  const card='<article class="trip-card discovery-card" aria-busy="true" data-initial-trip="'+esc(first.id)+'" style="min-height:510px"><div class="trip-image">'+(sources?'<picture>'+sources+image+'</picture>':image)+'</div><div class="trip-content"><h3>'+esc(first.cardTitle||first.title)+'</h3></div></article>';
  html=html.replace('<div class="loading-placeholder">Loading adventures...</div>',()=>card);
 }
 return html;
}
function prepare(root){
 const config=normalize(JSON.parse(fs.readFileSync(path.join(root,'js/homepage-config.json'),'utf8')));
 let manifest={};try{const source=fs.readFileSync(path.join(root,'js/image-manifest.js'),'utf8');const match=source.match(/window\.IMAGE_MANIFEST = (\{[\s\S]*\});/);if(match)manifest=JSON.parse(match[1]);}catch{}
 const choose=(source,width)=>{
  const record=manifest[source]||manifest.images?.[source];
  const variants=record?.webp||[];return (variants.find(item=>item.width>=width)||variants.at(-1))?.path||source;
 };
 const desktop=choose(config.hero.backgroundImage,1600),mobile=choose(config.presentation.heroMobileImage||config.hero.backgroundImage,640);
 if(!safeImage(desktop)||!safeImage(mobile))throw new Error('Invalid homepage image');
 const sheet=require('./bundle-homepage-styles.cjs').bundleHomepageStyles(root);
 let html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 html=html.replace(/<!-- INITIAL_HOMEPAGE_START -->[\s\S]*?<!-- INITIAL_HOMEPAGE_END -->\s*/,'');
 // Fallback reviews should not compete with the first visible trip photo.
 html=html.replace(/<img src="(https:\/\/lh3\.googleusercontent\.com\/[^"]+)"([^>]*class="reviewer-photo"[^>]*)>/g,'<img src="$1" fetchpriority="low"$2>');
 const first=firstCard(root,config);
 const preview=phonePreview(root,first,manifest);
 html=primeHomepage(html,config,manifest,first,preview);
 // The homepage bundle contains no relative assets. Keep the link if that changes.
 if(sheet){
  const css=fs.readFileSync(path.join(root,sheet),'utf8');
  if(!/url\s*\(|<\/style/i.test(css)){
   html=html.replace('<link rel="stylesheet" href="'+sheet+'">',()=>'<style id="homepage-styles">'+css+'</style>');
  }
 }
 // The header logo is only a few dozen pixels wide, even on desktop.
 html=html.replace(/<picture>[^<]*<source[^>]+><img[^>]+class="logo-img"[^>]*><\/picture>/g,
   picture=>picture.replace(/sizes="[^"]*"/g,'sizes="48px"'));
 const data=JSON.stringify(config).replace(/</g,'\\u003c');
 let early='',heroHints='';
 if(config.homeLayout==='explorer' && fs.existsSync(path.join(root,'css/explorer.css'))){
  const covers=['SmallPhone','LargePhone','Tablet','Desktop','Desktop'].map((slot,i)=>{
   const src=config.hero.deviceImages?.['cover'+slot]||(i<2&&config.presentation.heroMobileImage)||config.hero.backgroundImage;
   const size=[640,640,960,960,1600][i];
   const fallback=choose(src,size);
   const avif=manifest[src]?.avif?.find(v=>v.width>=size)?.path;
   return [avif||fallback,fallback];
  });
  // Discover only the active device's photo before catalogue scripts run.
  const media=['(width < 390px)','(390px <= width < 768px)','(768px <= width < 1100px)','(1100px <= width <= 1440px)','(width > 1440px)'];
  const {escapeHtml}=require('./generate-trip-pages');
  heroHints=covers.map(([src],i)=>src.endsWith('.avif')?
    '<link rel="preload" as="image" type="image/avif" fetchpriority="high" media="'+media[i]+'" href="'+escapeHtml(src)+'">':'').join('\n');
  const css=fs.readFileSync(path.join(root,'css/explorer.css'),'utf8');
  early='<style id="explorer-first-style">'+css+'</style>';
  html=html.replace('</head>',()=>early+'</head>');
  const hero='<section class="hero homepage-discovery-ready">';
  html=html.replace(hero,()=>hero+`<script>
  if(new URLSearchParams(location.search).get('homePreview')!=='classic'){
    document.body.classList.add('explorer');
    const [src,fallback]=${JSON.stringify(covers).replace(/</g,'\\u003c')}[innerWidth<390?0:innerWidth<768?1:innerWidth<1100?2:innerWidth<=1440?3:4];
    const img=new Image();img.className='ex-bg';img.alt='';img.fetchPriority='high';
    img.dataset.selected=src;img.onerror=()=>{img.onerror=null;if(src!==fallback)img.src=fallback;};
    document.currentScript.parentElement.prepend(img);img.src=src;
  }
  </script>`);
 }
 const initial=`<!-- INITIAL_HOMEPAGE_START -->
<link rel="preconnect" href="https://images.teamweekendtrekkers.com">
${early?heroHints:preview?'':firstCardHints(first,manifest)}
<!-- Discovery hides the fallback hero. Device overrides load through site-presentation. -->
<style>.homepage :is(.testimonials,.faq-section,.how-it-works,.why-choose-us){content-visibility:auto;contain-intrinsic-size:auto 420px}.hero{background-image:url("${desktop}");background-position:${config.presentation.heroFocalPoint}}@media(max-width:767px){.hero{background-image:url("${mobile}");background-position:${config.presentation.heroMobileFocalPoint}}}</style>
<script id="homepage-initial-config" type="application/json">${data}</script>
<!-- INITIAL_HOMEPAGE_END -->`;
 // Discover the first photo before the stylesheet bytes arrive.
 const marker=html.includes('<style id="homepage-styles">')?'<style id="homepage-styles">':'</head>';
 html=html.replace(marker,()=>initial+'\n'+marker);
 fs.writeFileSync(path.join(root,'index.html'),html);
 return {desktop,mobile};
}
if(require.main===module){
 const root=path.resolve(__dirname,'..');
 console.log(prepare(root));
 require('./bundle-homepage-styles.cjs').bundleBookingStyles(root);
}
module.exports={prepare,primeHomepage,firstCard,phonePreview};
