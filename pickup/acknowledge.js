'use strict';
(async () => {
  const el = id => document.getElementById(id);
  const slug = new URLSearchParams(location.search).get('trip') || '';
  const form = el('terms');
  try {
    if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(slug)) throw Error('Invalid link');
    await pickupApi.configure();
    const [trip] = await pickupApi.request('/rest/v1/pickup_departures?slug=eq.' + slug +
      '&open=eq.true&select=title,departure_date,ack_points,ack_enabled,ack_version');
    if (!trip?.ack_enabled || !trip.ack_points?.length) {
      el('status').textContent = 'This acknowledgement is not open. Please contact the Organizer.';
      return;
    }
    el('title').textContent = trip.title.replace(/^\d{1,2}(?:st|nd|rd|th)?\s+[A-Za-z]{3,9}\s+\d{4}\s*[-–·]\s*/i,'') || trip.title;
    el('date').textContent = new Date(trip.departure_date+'T12:00:00').toLocaleDateString('en-IN',
      {day:'numeric',month:'long',year:'numeric'}) + ' · Version ' + trip.ack_version;
    const checks = trip.ack_points.map((point, i) => {
      const label = document.createElement('article');
      label.className = 'point';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.required = true;
      const copy = document.createElement('span');
      const heading = document.createElement('button');
      heading.type = 'button';
      const panel = document.createElement('div');
      panel.hidden = true;
      panel.id = 'panel-'+i;
      heading.setAttribute('aria-controls',panel.id);
      heading.setAttribute('aria-expanded','false');
      heading.onclick = () => expand(panel.hidden ? input : null);
      const number = document.createElement('span');
      number.className = 'number';
      number.textContent = String(i+1).padStart(2,'0');
      const split = point.indexOf(' — ');
      const titled = split>0 && split<=75 && split+3<point.length;
      heading.append(number,titled?point.slice(0,split):point.length>52?point.slice(0,49)+'…':point);
      copy.textContent = titled?point.slice(split+3):point;
      const read = document.createElement('label');
      read.className = 'read';
      read.append(input,'I understand this point');
      heading.id = 'topic-'+i;
      copy.id = 'body-'+i;
      input.setAttribute('aria-describedby',heading.id+' '+copy.id);
      panel.append(copy,read);
      label.append(heading,panel);
      el('points').append(label);
      return input;
    });
    form.reset();
    el('meter').max = checks.length;
    function update() {
      const count = checks.filter(c=>c.checked).length;
      el('meter').value = count;
      el('count').textContent = count+' of '+checks.length+' confirmed';
      el('jump').textContent = count===checks.length?'Your details ↓':'Next unchecked ↓';
    }
    function expand(next) {
      checks.forEach((c,i)=>{
        el('panel-'+i).hidden = c!==next;
        el('topic-'+i).setAttribute('aria-expanded',String(c===next));
      });
    }
    checks.forEach((c,i)=>c.addEventListener('change',()=>{
      update();
      el('topic-'+i).firstElementChild.textContent=c.checked?'✓':String(i+1).padStart(2,'0');
      if(c.checked) advance();
    }));
    update();
    function advance() {
      const next = checks.find(c=>!c.checked);
      expand(next);
      const target = next?.closest('article') || el('details');
      (next ? target.querySelector('button') : el('name')).focus({preventScroll:true});
      target.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
    };
    el('jump').onclick = advance;
    form.addEventListener('invalid',event=>{
      if(checks.includes(event.target)){
        event.preventDefault();
        if(checks.find(c=>!c.checked)===event.target)advance();
      }
    },true);
    form.hidden = false;
    el('status').textContent = '';
    form.onsubmit = async event => {
      event.preventDefault();
      if (el('send').disabled) return;
      const name = el('name').value.trim();
      const phone = el('phone').value.trim();
      if (!name || !/^[+0-9 ()-]+$/.test(phone) || !/^\d{7,15}$/.test(phone.replace(/\D/g,''))) {
        el('status').textContent = 'Enter your full name and a valid booking phone number.';
        return;
      }
      el('send').disabled = true;
      el('status').textContent = 'Saving…';
      try {
        const ok = await pickupApi.request('/rest/v1/rpc/pickup_accept_terms',{
          p_trip:slug,p_version:trip.ack_version,p_name:name,p_phone:phone,
          p_checks:checks.map(c=>c.checked),p_accept:el('accept').checked
        });
        if (ok !== true) {
          el('status').textContent = 'The form may have changed or closed. Reload and review the latest points.';
          el('send').disabled = false;
          return;
        }
        form.hidden = true;
        form.reset();
        el('status').textContent = '';
        el('summary').textContent = name + ' · Booking phone ending ' + phone.replace(/\D/g,'').slice(-4);
        el('receipt').hidden = false;
        el('download').onclick = () => {
          const text = [trip.title,el('date').textContent,el('summary').textContent,
            ...trip.ack_points.map(p=>'✓ '+p),el('statement').textContent].join('\n\n');
          const a = document.createElement('a');
          a.download = 'acknowledgement-'+slug+'.txt';
          a.href = URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));
          a.click();
          setTimeout(()=>URL.revokeObjectURL(a.href),3000);
        };
        el('next').onclick = () => location.reload();
        window.scrollTo(0,0);
      } catch {
        el('status').textContent = 'Unable to confirm. Check your connection and retry.';
        el('send').disabled = false;
      }
    };
  } catch {
    el('status').textContent = 'Could not load the guidelines. Check your link and connection.';
  }
})();
