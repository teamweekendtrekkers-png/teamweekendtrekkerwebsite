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
    el('title').textContent = trip.title;
    el('date').textContent = trip.departure_date + ' · Version ' + trip.ack_version;
    const checks = trip.ack_points.map((point, i) => {
      const label = document.createElement('label');
      label.className = 'point';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.required = true;
      const copy = document.createElement('span');
      copy.textContent = (i+1) + '. ' + point;
      label.append(input,copy);
      el('points').append(label);
      return input;
    });
    form.reset();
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
