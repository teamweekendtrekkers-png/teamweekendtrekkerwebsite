(function () {
 'use strict';
 document.addEventListener('DOMContentLoaded', () => queueMicrotask(() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const running = new Map();
  const motionOff = () => reduced.matches || document.documentElement.getAttribute('data-site-animations') === 'false';
  // Animate only deliberate actions. Autoplay and content refreshes stay quiet.
  const feedback = new Map();
  function pulse(node) {
   if (!node?.animate || motionOff()) return;
   feedback.get(node)?.cancel();
   const effect = node.animate([{opacity:.68,translate:'0 3px'}, {opacity:1,translate:'0 0'}],
     {duration:170,easing:'ease-out'});
   feedback.set(node,effect);
   effect.onfinish = effect.oncancel = () => {
    if (feedback.get(node)===effect) feedback.delete(node);
   };
  }
  let notice,expiry;
  document.addEventListener('trip-save-result',event=>{
   if (!notice) {
    notice=document.createElement('div');
    notice.className='trip-save-status';
    notice.setAttribute('role','status');
    notice.setAttribute('aria-atomic','true');
    document.body.append(notice);
   }
   const {saved,ok}=event.detail;
   notice.textContent=!ok?'Storage unavailable. Changes apply to this visit only.':
     saved?'✓ Trip saved on this device':'Trip removed from saved trips';
   pulse(notice);
   clearTimeout(expiry);
   expiry=setTimeout(()=>{notice.textContent='';},ok?2300:4500);
  });
  document.addEventListener('click',event=>{
   const el=event.target.closest('button,a');
   if (!el || el.disabled || motionOff()) return;
   const target = el.matches('.calendar-day,.calendar-arrow') ? '.calendar-results h4' :
     el.closest('.media-nav') ? '.media-count' :
     el.matches('[data-trip-duration],[data-filter]') ? '#trip-results-status' : '';
   if(target)requestAnimationFrame(()=>pulse(document.querySelector(target)));
  },true);
  document.addEventListener('change',event=>{
   if(event.target.matches('.packing-checkbox'))pulse(document.querySelector('.packing-count'));
   if(event.target.matches('#dateSelect'))pulse(event.target);
  });
  const stopFeedback=()=>{for(const effect of feedback.values())effect.cancel();feedback.clear();};
  reduced.addEventListener('change',stopFeedback);
  new MutationObserver(()=>{if(motionOff())stopFeedback();}).observe(document.documentElement,
    {attributes:true,attributeFilter:['data-site-animations']});
  window.addEventListener('pagehide',()=>{
   stopFeedback();clearTimeout(expiry);if(notice)notice.textContent='';
  });
  function animateHeight(node, from, to, finish) {
   running.get(node)?.();
   if (motionOff() || !node.animate) { finish(); return; }
   const animation = node.animate([{height: from+'px'}, {height: to+'px'}], {duration:180, easing:'ease-out'});
   node.style.overflow = 'hidden';
   let done = false;
   const complete = () => {
    if (done) return; done = true;
    running.delete(node); node.style.overflow = ''; finish(); animation.cancel();
   };
   running.set(node, complete); animation.onfinish = complete;
  }
  document.addEventListener('click', event => {
   const summary = event.target.closest('summary');
   if (!summary || event.defaultPrevented || event.target.closest('a,button,input')) return;
   const panel = summary.parentElement;
   if (panel.tagName !== 'DETAILS' || motionOff() || !panel.animate) return;
   event.preventDefault();
   running.get(panel)?.();
   const wasOpen = panel.open, from = panel.getBoundingClientRect().height;
   panel.open = !wasOpen;
   const to = panel.getBoundingClientRect().height;
   panel.open = true;
   animateHeight(panel, from, to, () => { panel.open = !wasOpen; });
  });
  // Existing itinerary handlers keep control of which day is open.
  document.addEventListener('click', event => {
   if (motionOff() || !event.target.closest('.accordion-header')) return;
   const panels = [...document.querySelectorAll('.accordion-content')];
   panels.forEach(panel => running.get(panel)?.());
   const heights = panels.map(panel => panel.getBoundingClientRect().height);
   setTimeout(() => panels.forEach((panel, i) => {
    const open = panel.parentElement.classList.contains('active');
    const header = panel.parentElement.querySelector('.accordion-header');
    header?.setAttribute('aria-expanded', String(open));
    const to = panel.getBoundingClientRect().height;
    if (to === heights[i]) return;
    panel.style.display = 'block';
    animateHeight(panel, heights[i], to, () => { panel.style.display = ''; });
   }), 0);
  }, true);
  document.querySelectorAll('.accordion-header').forEach(header => header.setAttribute('aria-expanded', String(header.parentElement.classList.contains('active'))));
  const stop = () => [...running.values()].forEach(finish => finish());
  reduced.addEventListener('change', stop); window.addEventListener('beforeprint', stop, true);
  document.getElementById('submitSuccess')?.setAttribute('role','status');
  const total = document.getElementById('totalAmount');
  if (total) {
   let previous = total.textContent, pulse;
   new MutationObserver(() => {
    if (previous === total.textContent) return;
    previous = total.textContent;
    pulse?.cancel();
    if (!motionOff() && total.animate) {
     pulse = total.animate([{opacity:.65,translate:'0 3px'}, {opacity:1,translate:'0 0'}],
       {duration:180,easing:'ease-out'});
    }
   }).observe(total,{childList:true,characterData:true,subtree:true});
  }
  const bar = document.getElementById('mobileBookBtn');
  if (bar) {
   const reserve = () => {
    const height = getComputedStyle(bar).display === 'none' ? 0 : Math.ceil(bar.getBoundingClientRect().height)+12;
    document.body.style.setProperty('--booking-clearance', height+'px');
   };
   if (typeof ResizeObserver === 'function') new ResizeObserver(reserve).observe(bar);
   window.addEventListener('resize', reserve, {passive:true}); reserve();
  }
 }));
}());
