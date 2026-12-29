/* Reusable, library-photo festival campaign. No third-party runtime. */
(function(){
'use strict';
const safePath=v=>typeof v==='string'&&/^(?:images\/)[a-zA-Z0-9_./-]+$/.test(v)&&!v.split('/').includes('..');
const safeLink=v=>typeof v==='string'&&/^(?:trips\/|trips\.html(?:\?|$))[^\s<>"'\\]*$/.test(v)&&!v.split('/').includes('..');
function normalize(raw){if(!raw||typeof raw!=='object')return null;const c={...raw};if(!safePath(c.image)||!safeLink(c.buttonUrl)||!/^[-\w]{1,80}$/.test(c.id||''))return null;for(const k of ['startsAt','endsAt','countdownAt'])if(!Number.isFinite(Date.parse(c[k])))return null;if(Date.parse(c.endsAt)<=Date.parse(c.startsAt))return null;c.delaySeconds=Math.max(0,Math.min(60,Number(c.delaySeconds)||0));c.animation=['none','sparkles','confetti','fireworks'].includes(c.animation)?c.animation:'none';return c;}
const coastCampaign='varkala-january-2027';
function linkedCampaign(c,records,dates,now=new Date()){
  const auto=c.id.startsWith('auto-trip-');
  const custom=typeof c.title==='string'?c.title.trim():'';
  // Also support Manager 1.117 drafts which shipped with a fixed Varkala headline.
  if(!auto && c.id!==coastCampaign && custom)return c;
  const match=/^trips\/([^/?#]+)\/?([?#].*)?$/.exec(c.buttonUrl);
  if(!match || !records)return null;
  let slug;
  try{slug=decodeURIComponent(match[1]);}catch{return null;}
  const entry=auto ? [slug,records[slug]] : Object.entries(records).find(([id,t])=>
    id===slug || t?.publicSlug===slug ||
    (Array.isArray(t?.previousSlugs) && t.previousSlugs.includes(slug)));
  const trip=entry?.[1];
  const name=trip?.title ?? trip?.name;
  if(typeof name!=='string' || !name.trim())return null;
  const buttonUrl=typeof trip.publicSlug==='string' && /^[a-z0-9_-]+$/i.test(trip.publicSlug)
    ? 'trips/'+trip.publicSlug+'/'+(match[2]||'') : c.buttonUrl;
  if(auto){
    if(!safePath(trip.image)||!dates)return null;
    const departure=range=>range.start.getTime()+(dates.departureMinutes(trip)-330)*60000;
    const next=dates.getUpcomingDateRanges(trip,now).find(range=>departure(range)>now.getTime());
    if(!next)return null;
    const countdownAt=new Date(departure(next)).toISOString();
    return {...c,title:name.trim(),buttonUrl,image:trip.image,imageAlt:name.trim(),mobileImage:'',
      festival:next.originalLabel,description:trip.location||'',countdownAt,
      endsAt:Date.parse(c.endsAt)<departure(next)?c.endsAt:countdownAt};
  }
  return {...c,title:name.trim(),buttonUrl};
}
function scheduledCampaign(raw,now){
  const current=normalize(raw);
  if(!current || current.enabled!==true || now<Date.parse(current.startsAt))return null;
  if(now<Date.parse(current.endsAt))return current;
  const next=normalize({...current.nextBanner,startsAt:current.endsAt});
  return next?.enabled===true && next.id.startsWith('auto-trip-') && now<Date.parse(next.endsAt)?next:null;
}
if(typeof module==='object'&&module.exports){module.exports={normalize,safePath,safeLink,linkedCampaign,scheduledCampaign};return;}
const query=new URLSearchParams(location.search);
const preview=['localhost','127.0.0.1'].includes(location.hostname)&&query.has('festival-preview');
if(query.has('homePreview')&&!preview)return;
if(!preview&&!['/','/index.html'].includes(location.pathname))return;
async function boot(){let raw;try{const embedded=document.getElementById('homepage-initial-config');raw=embedded?JSON.parse(embedded.textContent):await fetch('js/homepage-config.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error();return r.json()});}catch{return;}
const campaign=preview?normalize(raw.festival):scheduledCampaign(raw.festival,Date.now());
if(!campaign)return;
const c=linkedCampaign(campaign,typeof tripsData==='object'?tripsData:null,window.TripDateUtils);
if(!c)return;
const emit=(action)=>{if(!preview)document.dispatchEvent(new CustomEvent('twt:festival',{detail:{campaign:c.id,action}}));};
const key='twt-festival:'+c.id; const daily=':day:'+new Date().toISOString().slice(0,10);function stored(store,suffix){try{return store.getItem(key+suffix)==='1';}catch{return false;}}function remember(store,suffix){try{store.setItem(key+suffix,'1');}catch{}}
if(!preview&&(stored(localStorage,':never')||(c.frequency==='daily'?stored(localStorage,daily):stored(sessionStorage,':seen'))))return;
const style=document.createElement('link');style.rel='stylesheet';style.href='css/festival-popup.css?v=6';const ready=new Promise(resolve=>{style.onload=()=>resolve(true);style.onerror=()=>resolve(false)});document.head.append(style);
const d=document.createElement('dialog');d.className='festival-dialog';d.setAttribute('aria-labelledby','festival-title');d.setAttribute('aria-describedby','festival-description');
d.innerHTML='<div class="festival-photo"><img><div class="festival-photo-shade"></div></div><button class="festival-close" aria-label="Close festival announcement">×</button><div class="festival-copy"><span class="festival-label"></span><h2 id="festival-title"></h2><p id="festival-description"></p><p class="festival-offer"></p><div class="festival-clock" aria-label="Festival countdown"><span class="festival-countdown-label"></span><div class="festival-digits"></div></div><a class="festival-cta"></a><div class="festival-dismiss"><button class="festival-later">Maybe later</button><button class="festival-never">Don’t show again</button></div></div>';
const text=(sel,v)=>d.querySelector(sel).textContent=String(v||'');text('.festival-label',c.festival);text('h2',c.title);text('#festival-description',c.description);text('.festival-offer',[c.priceLabel,c.offer,c.conditions].filter(Boolean).join(' · '));text('.festival-cta',c.buttonLabel);text('.festival-countdown-label',c.countdownLabel);const target=new URL(c.buttonUrl,location.href);target.searchParams.set('utm_source','festival_popup');target.searchParams.set('utm_campaign',c.id);d.querySelector('a').href=target.href;const img=d.querySelector('img');const mobile=matchMedia('(max-width:790px) and (min-height:501px), (max-width:560px)');
const coastal=c.id===coastCampaign || c.id.startsWith('auto-trip-');
function updatePhoto(){
  const photo=mobile.matches&&safePath(c.mobileImage)?c.mobileImage:c.image;
  const position=mobile.matches?c.mobileImagePosition:c.imagePosition;
  const focus=['top','center','bottom'].includes(position)?position:'center';
  if(window.ResponsiveImages){
    window.ResponsiveImages.set(img,photo,{sizes:'(max-width:520px) calc(100vw - 24px), 450px',focal:focus});
  }else{
    img.src=photo;
    img.style.objectPosition=focus;
  }
  // Keep the shoreline above the waves when the portrait photo fills a wide panel.
  if(c.id===coastCampaign && photo===c.image && focus==='center')img.style.objectPosition='50% 74%';
  img.fetchPriority='low';
}
updatePhoto();mobile.addEventListener?.('change',updatePhoto);img.alt=c.imageAlt||'';img.decoding='async';document.body.append(d);
let timer,animation,previousOverflow,returnFocus;const reduced=matchMedia('(prefers-reduced-motion: reduce)');
if(coastal){
  d.classList.add('festival-coast');
  if(c.title.length>32)d.classList.add('coast-long-title');
  if(raw.presentation?.animationsEnabled!==false && !navigator.connection?.saveData && c.animation!=='none'){
    d.classList.add('coast-motion');
  }
}
function stopEffects(){clearInterval(timer);cancelAnimationFrame(animation);d.querySelector('.festival-particles')?.remove();}
let clicked=false;function close(){if(d.open)d.close();}d.querySelector('.festival-close').onclick=close;d.querySelector('.festival-later').onclick=close;d.querySelector('.festival-never').onclick=()=>{emit('opt_out');remember(localStorage,':never');close();};d.addEventListener('click',e=>{if(e.target===d)close();});d.addEventListener('close',()=>{if(!clicked)emit('dismiss');stopEffects();mobile.removeEventListener?.('change',updatePhoto);d.remove();document.documentElement.style.overflow=previousOverflow;returnFocus?.focus();});d.querySelector('a').addEventListener('click',()=>{clicked=true;emit('trip_click');close();});
// Keep the four cells in place so entering the dialog only animates them once.
const digits=['Days','Hours','Minutes','Seconds'].map(unit=>{
  const cell=document.createElement('span'),strong=document.createElement('strong'),label=document.createElement('small');
  label.textContent=unit;
  cell.append(strong,label);
  d.querySelector('.festival-digits').append(cell);
  return strong;
});
function tick(){
  if(Date.now()>=Date.parse(c.endsAt)&&!preview){close();return;}
  const left=Math.max(0,Math.floor((Date.parse(c.countdownAt)-Date.now())/1000));
  d.querySelector('.festival-clock').hidden=c.showCountdown!==true||left===0;
  if(!left)return;
  const values=[Math.floor(left/86400),Math.floor(left/3600)%24,Math.floor(left/60)%60,left%60];
  digits.forEach((digit,i)=>{
    const value=String(values[i]).padStart(2,'0');
    if(digit.textContent!==value)digit.textContent=value;
  });
}
function particles(){if(raw.presentation?.animationsEnabled===false||navigator.connection?.saveData||c.animation==='none'||reduced.matches)return;const canvas=document.createElement('canvas');canvas.className='festival-particles';canvas.setAttribute('aria-hidden','true');const stage=d.querySelector(".festival-photo");stage.append(canvas);const ctx=canvas.getContext('2d');if(!ctx)return;const w=canvas.width=stage.clientWidth,h=canvas.height=stage.clientHeight,start=performance.now(),fireworks=c.animation==='fireworks';const dots=Array.from({length:fireworks?5:30},(_,i)=>({x:w*[.18,.76,.47,.83,.23][i]||Math.random()*w,y:fireworks?h*[.35,.61,.22,.24,.66][i]:Math.random()*h,v:20+Math.random()*35,r:1+Math.random()*2,delay:i*430}));
let last=-100;
// Brief glints of sunset and reflected light. Keep the horizon unobstructed.
const sky=['#ffe6a1','#ffab87','#fff9d9'];
const water=['#83fff0','#7ad8ff','#fff1ac'];
function glint(p,i,elapsed){
 const reflection=i%3===0;
 const x=p.x+Math.sin(elapsed/760+i)*6;
 const y=reflection ? .83*h+p.y*.16-elapsed*.001 : p.y*.53-elapsed*.007;
 const intensity=(1+Math.cos(elapsed/305+i*1.8))/2;
 const size=p.r*(.6+intensity);
 ctx.globalAlpha=Math.max(0,Math.min(1,elapsed/350,(3000-elapsed)/630))*intensity*.94;
 const palette=reflection ? water : sky;
 ctx.fillStyle=palette[Math.floor(i/3)%palette.length];
 ctx.beginPath();
 if(reflection){
   ctx.ellipse(x,y,size*1.6,size*.32,0,0,Math.PI*2);
 }else{
   ctx.moveTo(x,y-size*1.6);
   for(const [dx,dy] of [[1,0],[0,1.6],[-1,0],[0,-1.6]]){
     ctx.quadraticCurveTo(x,y,x+dx*size,y+dy*size);
   }
 }
 ctx.fill();
}
function frame(now){
 const elapsed=now-start;
 if(elapsed>3000||document.hidden){canvas.remove();return;}
 if(now-last<32){animation=requestAnimationFrame(frame);return;}
 last=now;
 ctx.clearRect(0,0,w,h);
 if(coastal && c.animation==='sparkles'){
   dots.forEach((p,i)=>glint(p,i,elapsed));
   animation=requestAnimationFrame(frame);
   return;
 }
 ctx.fillStyle='#f7d58a';for(const p of dots){if(fireworks){
 const t=(elapsed-p.delay)/1050;
 if(t<0||t>=1)continue;
 const radius=Math.min(w,h)*.24*(1-(1-t)**3);
 ctx.globalAlpha=(1-t*t)*.95;
 ctx.lineWidth=1.8;
 ctx.lineCap='round';
 for(let i=0;i<24;i++){
  const a=i*Math.PI/12+p.delay, r=radius*(i%2?.68:1);
  const x=Math.cos(a)*r,y=Math.sin(a)*r,fall=26*t*t;
  ctx.strokeStyle=['#ffcb51','#fff4ca','#ff896a','#76f2dc'][i%4];
  ctx.beginPath();
  ctx.moveTo(p.x+x*(.63+.32*t),p.y+y*(.63+.32*t)+fall);
  ctx.lineTo(p.x+x,p.y+y+fall);
  ctx.stroke();
 }
}else{p.y+=p.v/30;if(p.y>h)p.y=0;ctx.globalAlpha=.25+.6*Math.abs(Math.sin(now/550+p.x));if(c.animation==='confetti')ctx.fillRect(p.x,p.y,3,6);else{ctx.beginPath();ctx.arc(p.x,p.y,p.r,0,Math.PI*2);ctx.fill();}}}animation=requestAnimationFrame(frame);}animation=requestAnimationFrame(frame);}
reduced.addEventListener?.('change',()=>{if(reduced.matches){cancelAnimationFrame(animation);d.querySelector('.festival-particles')?.remove();}});
setTimeout(async()=>{if(!await ready||(!preview&&(document.hidden||document.querySelector("dialog[open]")||document.activeElement?.matches("input,textarea,select")))||typeof d.showModal!=='function')return;if(!preview&&(Date.now()>=Date.parse(c.endsAt)||c.enabled!==true))return;returnFocus=document.activeElement;previousOverflow=document.documentElement.style.overflow;d.showModal();emit('view');document.documentElement.style.overflow='hidden';remember(sessionStorage,':seen');remember(localStorage,daily);tick();timer=setInterval(tick,1000);particles();},preview?100:c.delaySeconds*1000);
}boot();
})();
