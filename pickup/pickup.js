'use strict';
(() => {
  const byId = id => document.getElementById(id);
  const slug = new URLSearchParams(location.search).get('trip') || '';
  const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  const announce = text => { byId('confirmation').textContent = text; };
  const submit = (form, action) => form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = form.querySelector('button');
    if (button.disabled) return;
    button.disabled = true;
    try { await action(); } catch (error) { announce(error.message); }
    finally { button.disabled = false; }
  });
  const previousInvite = new URLSearchParams(location.hash.slice(1)).get('checkin');
  const legacy = uuid.test(previousInvite || '');
  const storageKey = `twt-shared-checkin:${slug}`;
  let code;
  const call = data => pickupApi.request('/rest/v1/rpc/pickup_group_checkin',
    {p_departure: slug, p_code: code, p_legacy: legacy, ...data});
  let stops = [];
  let departureTitle, itineraryUrl;
  let tripDetailsRequested = false;
  let passengerNames = [];
  let genders = [];

  function genderField(index) {
    const label = document.createElement('label');
    const select = document.createElement('select');
    select.required = true;
    select.id = `gender-${index + 1}`;
    label.htmlFor = select.id;
    label.textContent = index === 0 ? 'Lead traveller gender' :
      `Traveller ${index + 1} gender`;
    for (const [value, text] of [
      ['', 'Select gender'], ['woman', 'Woman'], ['man', 'Man'], ['non-binary', 'Non-binary'],
    ]) select.add(new Option(text, value));
    select.value = genders[index] || '';
    select.addEventListener('change', () => { genders[index] = select.value; });
    const row = document.createElement('div');
    row.append(label, select);
    return row;
  }

  function renderPassengers() {
    const count = Number(byId('people').value);
    const fields = byId('passengerFields');
    const extra = Number.isInteger(count) && count >= 2 && count <= 50 ? count - 1 : 0;
    const photos = byId('idFields');
    if (photos && !byId('idPhotos').hidden) {
      while (photos.children.length > extra+1) photos.lastElementChild.remove();
      while (photos.children.length < extra+1) {
        const label = document.createElement('label');
        label.textContent = photos.children.length ? 'Traveller '+(photos.children.length+1)+' · ID photo' : 'Lead traveller · ID photo';
        const input = document.createElement('input');
        input.type='file';
        input.accept='image/jpeg,image/png,image/webp';
        input.style.cssText='box-sizing:border-box;min-width:0;width:100%;max-width:100%;padding:8px;margin:4px 0 10px';
        label.append(input);
        photos.append(label);
      }
    }
    byId('leadGender').replaceChildren(genderField(0));
    byId('passengers').hidden = extra === 0;
    fields.replaceChildren(...Array.from({length: extra}, (_, index) => {
      const row = document.createElement('div');
      const label = document.createElement('label');
      const input = document.createElement('input');
      input.id = `passenger-${index + 2}`;
      input.required = true;
      input.pattern = ".*\\S.*";
      input.maxLength = 100;
      input.autocomplete = 'off';
      input.value = passengerNames[index] || '';
      input.addEventListener('input', () => { passengerNames[index] = input.value; });
      label.htmlFor = input.id;
      label.textContent = `Traveller ${index + 2} name`;
      row.append(label, input, genderField(index + 1));
      return row;
    }));
  }
  byId('people').addEventListener('input', renderPassengers);

  function linkTripDetails() {
    if (tripDetailsRequested) return;
    tripDetailsRequested = true;
    const link = byId('checkinTripDetails');
    if (itineraryUrl) {
      try {
        const url = new URL(itineraryUrl);
        if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) {
          link.href = url.href;
          link.rel = 'noopener noreferrer';
          link.textContent = 'View itinerary & trip details';
          return;
        }
      } catch { /* Use automatic matching for an invalid override. */ }
    }
    const catalogue = document.createElement('script');
    catalogue.src = '/js/trips-data.js';
    catalogue.addEventListener('load', () => {
      const normalize = value => value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      const title = '-' + normalize(departureTitle) + '-';
      const base = value => normalize(value).replace(/-\d+-days?-\d+-nights?$/, '');
      const candidates = Object.entries(tripsData).filter(([key, trip]) => {
        const tripTitle = base(trip.title || '');
        const route = trip.publicSlug || key;
        return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(route) &&
          (('-' + slug + '-').includes('-' + route + '-') ||
            (tripTitle && title.includes('-' + tripTitle + '-')));
      });
      const named = candidates.filter(([, trip]) => base(trip.title || '') && title.includes('-' + base(trip.title) + '-'));
      const matches = named.length ? named : candidates;
      if (matches.length !== 1) return;
      const [key, trip] = matches[0];
      link.href = '/trips/' + (trip.publicSlug || key) + '/';
      link.textContent = 'View itinerary & trip details';
    });
    document.head.append(catalogue);
  }

  const money = paise => '₹' + (paise / 100).toLocaleString('en-IN', {maximumFractionDigits: 2});
  const amount = id => Math.round(byId(id).valueAsNumber * 100);
  const owing = () => byId('statusPaid').value === 'due';
  function updateTotal() {
    const due = owing();
    byId('pending').hidden = byId('due').disabled = byId('method').disabled = !due;
    byId('paid').min = due ? '0' : '0.01';
    const sum = amount('paid') + (due ? amount('due') : 0);
    byId('groupTotal').textContent = byId('statusPaid').value && Number.isFinite(sum) ?
      'Group total · ' + money(sum) + (due ? '' : ' · ₹0 due') : '';
    byId('ack').checked = false;
  }
  for (const id of ['paid','due','method','statusPaid','people']) byId(id).addEventListener('input', updateTotal);
  function payment(data) {
    byId('paid').value = data.paidPaise == null ? '' : data.paidPaise / 100;
    byId('due').value = data.balancePaise > 0 ? data.balancePaise / 100 : '';
    byId('statusPaid').value = data.balancePaise == null ? '' : data.balancePaise ? 'due' : 'full';
    byId('statusPaid').disabled = byId('due').readOnly = !!data.balanceLocked;
    byId('locked').hidden = !data.balanceLocked;
    byId('method').value = data.balanceMethod || '';
    updateTotal();
  }
  function complete(data, files=[]) {
    payment(data);
    const point = stops.find(stop => stop.id === data.stop);
    if (!point) return false;
    byId('checkin').hidden = true;
    byId('checkinComplete').hidden = false;
    if(typeof pickupIdentity!=='undefined'){
      byId('editCheckin').disabled=true;
      pickupIdentity.upload(slug,code,[data.name,...(data.passengers||[])].slice(0,data.people),files)
        .finally(()=>{byId('editCheckin').disabled=false;});
    }
    linkTripDetails();
    const details = byId('checkinDetails');
    details.textContent = `${data.people} traveller${data.people === 1 ? '' : 's'} · ${point.name} · ${point.pickup_time}`;
    const map = mapLink(point.map_url);
    if (map) details.append(' · ', map);
    const names = (data.passengers || []).filter(Boolean);
    if (names.length) details.append(document.createElement('br'), `Travelling with ${names.join(', ')}`);
    if (data.paidPaise != null) details.append(document.createElement('br'),
      'Group · Paid ' + money(data.paidPaise) + ' · ' + (data.balancePaise ?
        money(data.balancePaise) + ' due ' + (data.balanceMethod || '').toUpperCase() : 'Paid in full') +
      (data.balanceLocked ? ' · Balance locked by organiser' : ' · Self-reported'));
    announce('');
    byId('checkinCompleteTitle').focus();
    return true;
  }

  function fill(data) {
    payment(data);
    byId('name').value = data.name || '';
    byId('phone').value = data.phone || '';
    byId('people').value = data.people || 1;
    passengerNames = data.passengers || [];
    genders = data.genders || [];
    renderPassengers();
    byId('stop').value = data.stop || '';
  }

  submit(byId('checkin'), async () => {
    const inputs = Array.from(document.querySelectorAll('#idFields input'));
    const files = inputs.map(input=>input.files[0]);
    if (!legacy) {
      try { localStorage.setItem(storageKey, code); } catch {}
    }
    const data = await call({p_name: byId('name').value,
      p_phone: byId('phone').value, p_people: Number(byId('people').value), p_stop: byId('stop').value,
      p_paid_paise: amount('paid'), p_balance_paise: owing() ? amount('due') : 0,
      p_method: owing() ? byId('method').value : null, p_ack: byId('ack').checked,
      p_genders: Array.from({length: Number(byId('people').value)}, (_, index) => genders[index] || ''),
      p_passengers: [...byId('passengerFields').querySelectorAll('input')].map(input => input.value.trim())});
    if (!data) return announce('Check-in has closed. Please contact your captain.');
    if (data.rateLimited) return announce('Too many check-ins at once. Please try again in a minute.');
    if (data.contactOrganizer) return announce('Please reopen this link in the browser where you checked in, or contact your captain for help.');
    if (!complete(data,files)) announce('Your check-in was saved. Refresh to see the latest pickup details.');
    else inputs.forEach(input=>{input.value='';});
  });

  byId('editCheckin').addEventListener('click', () => {
    byId('checkinComplete').hidden = true;
    byId('checkin').hidden = false;
    byId('stop').focus();
  });

  function mapLink(value) {
    try {
      const url = new URL(value);
      if (url.protocol !== 'https:') return null;
      const a = document.createElement('a');
      a.href = url.href;
      a.textContent = 'Open map';
      return a;
    } catch { return null; }
  }

  async function start() {
    if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(slug)) throw new Error('Open the departure link shared by your captain.');
    await pickupApi.configure();
    const [departures, locations] = await Promise.all([
      pickupApi.request(`/rest/v1/pickup_departures?slug=eq.${slug}&select=title,departure_date,packing,allow_id_upload,itinerary_url,ack_enabled`),
      pickupApi.request(`/rest/v1/pickup_stops?departure=eq.${slug}&select=id,name,pickup_time,landmark,map_url&order=position`),
    ]);
    if (!departures.length) throw new Error('This departure is unavailable.');
    const trip = departures[0];
    if (trip.ack_enabled && byId('ackAction')) {
      byId('ackLink').href = 'acknowledge.html?trip=' + slug;
      byId('ackAction').hidden = false;
    }
    if (trip.allow_id_upload && typeof pickupIdentity!=='undefined') {
      byId('idPhotos').hidden=false;
      renderPassengers();
    }
    departureTitle = trip.title;
    itineraryUrl = trip.itinerary_url;
    stops = locations;
    byId('trip').textContent = trip.title;
    const travelDate = byId('travelDate');
    travelDate.dateTime = trip.departure_date;
    travelDate.textContent = new Intl.DateTimeFormat('en-IN', {
      dateStyle: 'full', timeZone: 'Asia/Kolkata',
    }).format(new Date(trip.departure_date + 'T00:00:00Z'));
    travelDate.hidden = false;
    byId('stop').add(new Option('Choose a pickup point', ''));
    for (const stop of stops) {
      byId('stop').add(new Option(stop.name, stop.id));
      const item = document.createElement('li');
      item.className = 'pickup-point';
      const name = document.createElement('details');
      name.open = true;
      const summary = document.createElement('summary');
      const landmark = document.createElement('p');
      summary.textContent = stop.name;
      landmark.textContent = stop.landmark || 'No extra landmark details.';
      name.append(summary, landmark);
      const time = document.createElement('span');
      time.className = 'pickup-time';
      time.textContent = stop.pickup_time;
      const map = mapLink(stop.map_url);
      if (map) map.textContent = 'Map';
      item.append(name, time, map || document.createElement('span'));
      byId('stops').append(item);
    }
    if (!stops.length) byId('stops').textContent = 'Pickup points will appear here once the organizer adds them.';
    byId('packingSection').hidden = !trip.packing.length;
    const grid = byId('thingsToCarryGrid');
    for (const [index, text] of trip.packing.entries()) {
      const item = document.createElement('div');
      item.className = 'carry-item';
      item.textContent = text;
      // Retain ticks saved by the first version of the departure checklist.
      try {
        const previous = `pickup-packing:${slug}:${index}:${text}`;
        if (localStorage.getItem(previous) === 'yes') {
          const state = PackingChecklist.createState(localStorage, `twt-packing:v1:pickup:${slug}`);
          const key = text.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();
          const count = [...grid.children].filter(row => row.textContent.normalize('NFC')
            .replace(/\s+/g, ' ').trim().toLowerCase() === key).length;
          state.checked.add(`${key.slice(0, 1100)}#${count}`);
          state.save();
          if (state.persistent) localStorage.removeItem(previous);
        }
      } catch {}
      grid.append(item);
    }
    PackingChecklist.install(window, `pickup:${slug}`);
    byId('departure').hidden = false;
    let saved;
    try { saved = localStorage.getItem(storageKey); } catch {}
    code = legacy ? previousInvite : uuid.test(saved || '') ? saved : crypto.randomUUID();
    if (legacy || uuid.test(saved || '')) {
      const previous = await call({});
      if (previous) {
        fill(previous);
        if (previous.updatedAt && complete(previous)) return bindShare();
      } else if (legacy) {
        announce('This older link is closed. Ask your captain for the shared departure link.');
        return bindShare();
      }
    }
    renderPassengers();
    byId('checkin').hidden = false;
    if (!stops.length) {
      byId('checkin').querySelector('button').disabled = true;
      announce('Check-in opens when a pickup point is available.');
    }
    bindShare();
  }

  function bindShare() {
    byId('share').hidden = false;
    byId('share').addEventListener('click', async () => {
      const shareUrl = new URL(location.pathname, location.origin);
      shareUrl.searchParams.set('trip', slug);
      try { await navigator.clipboard.writeText(shareUrl.href); byId('notice').textContent = 'Departure link copied.'; }
      catch { byId('notice').textContent = shareUrl.href; }
    });
  }
  start().catch(error => { byId('notice').textContent = error.message; });
})();
