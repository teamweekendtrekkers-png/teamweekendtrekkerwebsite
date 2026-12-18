'use strict';
const fs=require('node:fs'),path=require('node:path');
const {normalize,safeImage}=require('../js/homepage-settings');
// Use the same visibility and sort rules as Explore Destinations.
function firstCardHints(root,config,manifest){
 if(!fs.existsSync(path.join(root,'js/trips-data.js')))return '';
 const {readTripsData,escapeHtml}=require('./generate-trip-pages');
 const {visibleTrips}=require('../js/homepage-settings');
 const {sortTrips,imagePath}=require('../js/trip-discovery');
 const now=new Date();
 const trips=Object.entries(readTripsData(root)).map(([id,trip])=>({...trip,id}));
 const [first]=sortTrips(visibleTrips(trips,config,now),now,config.exploreDefaultSort==='manager'?'manager':'next','',config.tripDisplayOrder?.explore||[]);
 if(!first)return '';
 return [['SmallPhone','(width < 390px)'],['LargePhone','(390px <= width < 768px)']].map(([slot,media])=>{
  const src=first['cardCover'+slot]||first['cover'+slot]||imagePath(first);
  const variants=(manifest[src]?.webp||[]).filter(v=>Number.isInteger(v.width)&&v.width>0);
  if(!variants.length)return '';
  const srcset=variants.map(v=>escapeHtml(v.cdn||v.path)+' '+v.width+'w').join(', ');
  return '<link rel="preload" as="image" imagesrcset="'+srcset+'" imagesizes="calc(88vw - 25px)" media="'+media+'" fetchpriority="high">';
 }).join('\n');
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
 require('./bundle-homepage-styles.cjs').bundleHomepageStyles(root);
 let html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 html=html.replace(/<!-- INITIAL_HOMEPAGE_START -->[\s\S]*?<!-- INITIAL_HOMEPAGE_END -->\s*/,'');
 // Fallback reviews should not compete with the first visible trip photo.
 html=html.replace(/<img src="(https:\/\/lh3\.googleusercontent\.com\/[^"]+)"([^>]*class="reviewer-photo"[^>]*)>/g,'<img src="$1" fetchpriority="low"$2>');
 const data=JSON.stringify(config).replace(/</g,'\\u003c');
 const initial=`<!-- INITIAL_HOMEPAGE_START -->
<link rel="preconnect" href="https://images.teamweekendtrekkers.com">
${firstCardHints(root,config,manifest)}
<link rel="preload" as="image" href="${desktop}" media="(min-width:768px)" fetchpriority="high">
<link rel="preload" as="image" href="${mobile}" media="(max-width:767px)" fetchpriority="high">
<style>.hero{background-image:url("${desktop}");background-position:${config.presentation.heroFocalPoint}}@media(max-width:767px){.hero{background-image:url("${mobile}");background-position:${config.presentation.heroMobileFocalPoint}}}</style>
<script id="homepage-initial-config" type="application/json">${data}</script>
<!-- INITIAL_HOMEPAGE_END -->`;
 html=html.replace('</head>',initial+'\n</head>');fs.writeFileSync(path.join(root,'index.html'),html);
 return {desktop,mobile};
}
if(require.main===module){
 const root=path.resolve(__dirname,'..');
 console.log(prepare(root));
 require('./bundle-homepage-styles.cjs').bundleBookingStyles(root);
}
module.exports={prepare};
