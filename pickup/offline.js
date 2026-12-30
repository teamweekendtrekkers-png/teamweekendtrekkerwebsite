'use strict';
(() => {
  if (!navigator.serviceWorker || !window.crypto?.subtle) return;
  const el = id => document.getElementById(id);
  const storageKey = 'twt-captain-offline-v1';
  const encoder = new TextEncoder();
  let roster, timer, version = 0;
  const message = text => { el('snapshotMessage').textContent = text; };
  function read() {
    try {
      const item = JSON.parse(localStorage.getItem(storageKey));
      if (item && item.expires > Date.now()) return item;
      if (item) localStorage.removeItem(storageKey);
    } catch {}
    return null;
  }
  function reset(data) {
    version++;
    roster = data;
    clearTimeout(timer);
    const saved = read();
    if (saved) timer = setTimeout(() => reset(roster), Math.min(86400000, saved.expires - Date.now() + 1));
    el('savedRows').replaceChildren();
    el('hideRows').hidden = true;
    el('snapshotForm').reset();
    el('snapshotForm').hidden = false;
    el('snapshotAction').disabled = false;
    el('snapshotAction').textContent = data ? 'Save offline copy' : 'Unlock offline copy';
    el('forget').hidden = !saved;
    el('saveOffline').hidden = !data;
    el('snapshot').hidden = !!data || !saved;
    el('snapshotHint').textContent = data
      ? 'Private devices only. Use a different passphrase from your login. Replaces any saved list. Read-only for up to 24 hours, even if access is revoked. Delete after use.'
      : saved ? 'Read-only until ' + new Date(saved.expires).toLocaleString() : '';
    message('');
  }
  async function derive(phrase,salt) {
    const base = await crypto.subtle.importKey('raw',encoder.encode(phrase),'PBKDF2',false,['deriveKey']);
    return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},base,
      {name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  }
  function show(data) {
    const rows = el('savedRows');
    const line = (tag,text) => {
      const node = document.createElement(tag);
      node.textContent = text;
      rows.append(node);
      return node;
    };
    line('h2',data.title + ' · ' + data.date);
    line('p','Read-only · Saved ' + new Date(data.savedAt).toLocaleString() + '. Sign in online for changes.');
    const search = line('input','');
    search.type = 'search';
    search.autocomplete = 'off';
    search.placeholder = 'Search name or phone';
    search.setAttribute('aria-label', search.placeholder);
    const count = line('p','');
    count.setAttribute('role','status');
    const entries = [];
    for (const stop of data.stops) {
      const heading = line('h3',[stop.name,stop.time,stop.landmark].filter(Boolean).join(' · '));
      for (const p of stop.parties) {
        const row = line('p',[p.name,...(p.passengers || [])].join(', ') + ' · ' + (p.boarded || 0) + '/' + p.people + ' boarded · ');
        const call = document.createElement('a');
        call.href = 'tel:' + p.phone.replace(/[^0-9+]/g,'');
        call.textContent = p.phone;
        row.append(call);
        entries.push({row,heading,p});
      }
    }
    search.addEventListener('input', () => {
      let shown = 0;
      for (const entry of entries) entry.heading.hidden = true;
      for (const {row,heading,p} of entries) {
        row.hidden = !window.matchesTraveller(p,search.value.trim());
        if (!row.hidden) { heading.hidden = false; shown++; }
      }
      count.textContent = shown ? shown + ' groups shown' : 'No matching travellers.';
    });
    el('snapshotForm').hidden = true;
    el('hideRows').hidden = false;
  }
  el('snapshotForm').onsubmit = async event => {
    event.preventDefault();
    const current = version;
    const phrase = el('phrase').value;
    el('phrase').value = '';
    if (phrase.trim().length < 12) return message('Enter at least 12 characters.');
    el('snapshotAction').disabled = true;
    message('Working…');
    try {
      if (roster) {
        const {title,date,stops} = roster;
        const savedAt = Date.now();
        const expires = Math.min(savedAt + 86400000,Date.parse(date + 'T00:00:00+05:30') + 8*86400000);
        if (!(expires > savedAt)) throw Error();
        const data = {title,date,savedAt,expires,stops:stops.map(({name,time,landmark,parties}) =>
          ({name,time,landmark,parties:parties.map(({name,phone,people,passengers,boarded}) =>
            ({name,phone,people,passengers,boarded}))}))};
        const salt = crypto.getRandomValues(new Uint8Array(16));
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const key = await derive(phrase,salt);
        const encrypted = await crypto.subtle.encrypt({name:'AES-GCM',iv},key,encoder.encode(JSON.stringify(data)));
        await navigator.serviceWorker.register('sw.js');
        await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(reject,20000))]);
        if (current !== version) return;
        localStorage.setItem(storageKey,JSON.stringify({salt:[...salt],iv:[...iv],bytes:[...new Uint8Array(encrypted)],expires}));
        reset(roster);
        el('snapshot').hidden = false;
        message('Saved until ' + new Date(expires).toLocaleString() + '. Reopen this link on this device and unlock with your passphrase.');
      } else {
        const item = read();
        const key = await derive(phrase,new Uint8Array(item.salt));
        const bytes = await crypto.subtle.decrypt({name:'AES-GCM',iv:new Uint8Array(item.iv)},key,new Uint8Array(item.bytes));
        if (current !== version) return;
        const data = JSON.parse(new TextDecoder().decode(bytes));
        if (data.expires !== item.expires || data.expires <= Date.now()) throw Error();
        show(data);
        message('');
      }
    } catch {
      if (current === version) message(roster ? 'Could not save. Check connectivity, departure date and browser storage.' : 'Unable to unlock. Check the passphrase or sign in online.');
    } finally {
      if (current === version) el('snapshotAction').disabled = false;
    }
  };
  el('saveOffline').onclick = () => { el('snapshot').hidden = false; el('phrase').focus(); };
  el('hideRows').onclick = () => reset();
  el('forget').onclick = () => {
    if (!confirm('Delete the saved pickup list from this browser?')) return;
    localStorage.removeItem(storageKey);
    reset(roster);
  };
  window.addEventListener('storage', e => { if (!e.key || e.key === storageKey) reset(roster); });
  window.addEventListener('pagehide', () => reset(roster));
  window.rosterVault = {online:reset,reset};
  reset();
})();
