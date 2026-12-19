/* Tab-only recovery for accidental navigation. Never retain payment details. */
document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('checkoutForm');
  const cards = document.getElementById('travellerCards');
  if (!cards.querySelector('fieldset')) return;
  const key = 'twt-checkout-draft';
  const scope = () => ['trip','date','people'].map(k=>new URLSearchParams(location.search).get(k)).join('|');
  const inputs = () => [...form.querySelectorAll('#fullName,#email,#phone,#altPhone,#travellerCards input,#travellerCards select')];
  const progress = document.getElementById('remainingFields');
  const reset = document.getElementById('forgetDraft');
  let finished = false;
  function update() {
    const fields = inputs();
    const missing = fields.filter(x => !x.validity.valid || (x.required && !x.value.trim())).length;
    progress.textContent = missing ? missing + (missing===1?' field left':' fields left') : 'Details complete';
    reset.hidden = !fields.some(x=>x.value);
  }
  function clear() {
    try { sessionStorage.removeItem(key); } catch {}
  }
  function save() {
    if (finished) return;
    const fields = inputs();
    if (!fields.some(x=>x.value)) return clear();
    const values = Object.fromEntries(fields.map(x=>[x.id,x.value]));
    try { sessionStorage.setItem(key, JSON.stringify({scope:scope(),expires:Date.now()+1800000,values})); } catch {}
  }
  try {
    const draft = JSON.parse(sessionStorage.getItem(key));
    if (draft && draft.expires > Date.now() && draft.scope === scope()) {
      for (const field of inputs()) {
        const value = draft.values[field.id];
        if (typeof value !== 'string') continue;
        if (field.value && !field.id.startsWith('traveller-')) continue;
        if (field.tagName==='SELECT' && ![...field.options].some(o=>o.value===value)) continue;
        field.value = value;
        field.dispatchEvent(new Event('change',{bubbles:true}));
      }
    } else clear();
  } catch { clear(); }
  reset.addEventListener('click', () => {
    if(!confirm('Clear the saved contact and traveller details for this booking?'))return;
    clear();
    for(const field of inputs()){
      field.value='';
      field.dispatchEvent(new Event('change',{bubbles:true}));
    }
    cards.querySelectorAll('.folded .fold-traveller').forEach(b=>b.click());
    update();
  });
  for(const event of ['input','change','travellers-rendered'])form.addEventListener(event,()=>queueMicrotask(update));
  window.addEventListener('pagehide',save);
  document.addEventListener('twt:booking-accepted',()=>{finished=true;clear();});
  update();
});
