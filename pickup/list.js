'use strict';
(() => {
  const el = id => document.getElementById(id);
  let credentials;
  let revision = 0;
  let busy = false;
  let manifest;
  const status = text => { el('notice').textContent = text; };

  const genderLabels = new Map([['man', 'Man'], ['woman', 'Woman'], ['non-binary', 'Non-binary']]);

  function traveller(party, index, name) {
    const gender = genderLabels.get(party.genders?.[index]);
    if (!gender) return name;
    return (name || 'Traveller ' + (index + 1)) + ' (' + gender + ')';
  }

  function render(data) {
    manifest = data;
    el('tripLabel').textContent = `${data.date} · ${data.title}`;
    const total = data.stops.reduce((sum, stop) => sum + stop.parties.reduce((n, row) => n + row.people, 0), 0);
    const parties = data.stops.flatMap(stop => stop.parties);
    const boarding = parties.some(party => party.boardingId);
    const boarded = parties.reduce((sum, party) => sum + (party.boarded || 0), 0);
    el('total').textContent = boarding ? `${boarded} of ${total} boarded` : `${total} travellers checked in`;
    // Count the whole departure, even when only waiting parties are visible.
    const counts = {man: 0, woman: 0, 'non-binary': 0, missing: 0};
    for (const party of parties) {
      for (let index = 0; index < party.people; index++) {
        const value = party.genders?.[index];
        counts[genderLabels.has(value) ? value : 'missing']++;
      }
    }
    if (total) {
      const summary = [`Men ${counts.man}`, `Women ${counts.woman}`];
      if (counts['non-binary']) summary.push(`Non-binary ${counts['non-binary']}`);
      if (counts.missing) summary.push(`Not provided ${counts.missing}`);
      el('total').textContent += ' · ' + summary.join(' · ');
    }
    el('boardingFilter').hidden = !boarding;
    const waitingOnly = boarding && el('waitingOnly').checked;
    const items = data.stops.flatMap(stop => {
      const visible = waitingOnly ? stop.parties.filter(party => party.boarded < party.people) : stop.parties;
      if (!visible.length) return [];
      const section = document.createElement('section');
      const title = document.createElement('h3');
      const detail = document.createElement('p');
      const list = document.createElement('ul');
      const expected = stop.parties.reduce((sum, party) => sum + party.people, 0);
      const onBoard = stop.parties.reduce((sum, party) => sum + (party.boarded || 0), 0);
      title.textContent = `${stop.name} · ${boarding ? `${onBoard} of ${expected} boarded` : `${expected} travellers`}`;
      detail.textContent = [stop.time, stop.landmark].filter(Boolean).join(' · ');
      for (const party of visible) {
        const row = document.createElement('li');
        const call = document.createElement('a');
        call.href = `tel:${party.phone.replace(/[^0-9+]/g, '')}`;
        call.textContent = `Call ${party.phone}`;
        row.append(`${traveller(party, 0, party.name)} · ${party.people} travelling · `, call);
        const names = Array.from({length: party.people - 1}, (_, i) =>
          traveller(party, i + 1, party.passengers?.[i])).filter(Boolean);
        if (names.length) row.append(document.createElement('br'), `Travelling with ${names.join(', ')}`);
        if (Array.isArray(party.acknowledged)) {
          const labels = [party.name, ...(party.passengers || [])];
          const line = document.createElement('p');
          line.textContent = 'Guidelines · ' + party.acknowledged.map((ok,i) =>
            (labels[i] || 'Traveller ' + (i+1)) + (ok ? ' – acknowledged' : ' – pending')).join(' · ');
          row.append(line);
        }
        if (party.boardingId) {
          if(typeof pickupIdentity!=='undefined') pickupIdentity.viewer(row,party.boardingId,[party.name,...(party.passengers||[])].slice(0,party.people),()=>credentials);
          const printCount = document.createElement('span');
          printCount.className = 'print-count';
          printCount.textContent = ' | Boarded ' + (party.boarded || 0) + ' / ' + party.people;
          row.append(printCount);
          const controls = document.createElement('div');
          const save = document.createElement('button');
          save.type = 'button';
          if (party.people === 1) {
            save.textContent = party.boarded ? 'Mark as expected' : 'Mark boarded';
            save.addEventListener('click', () => saveBoarding(party, party.boarded ? 0 : 1, save));
          } else {
            const label = document.createElement('label');
            const count = document.createElement('select');
            count.setAttribute('aria-label', `Boarded count for ${party.name}`);
            for (let n = 0; n <= party.people; n++) {
              count.add(new Option(`${n} of ${party.people}`, n, false, n === party.boarded));
            }
            label.append('Boarded ', count);
            save.textContent = 'Save count';
            save.addEventListener('click', () => saveBoarding(party, Number(count.value), save));
            controls.append(label);
          }
          controls.append(save);
          row.append(controls);
        }
        list.append(row);
      }
      section.append(title, detail, list);
      return section;
    });
    if (waitingOnly && !items.length) {
      const message = document.createElement('p');
      message.textContent = 'Everyone on the list has boarded.';
      items.push(message);
    }
    el('groups').replaceChildren(...items);
    const formatter = new Intl.NumberFormat('en-IN', {style: 'currency', currency: 'INR'});
    const details = [];
    for (const stop of data.stops) {
      for (const party of stop.parties) {
        const lines = [
          party.paidPaise != null ? 'Reported paid: ' + formatter.format(party.paidPaise / 100) : '',
          party.paidPaise != null && party.balancePaise != null ? 'Group total: ' + formatter.format((party.paidPaise + party.balancePaise) / 100) : '',
          party.balanceLocked ? 'Balance set by manager' : party.paidPaise != null ? 'Self-reported' : '',
          party.balancePaise > 0 && party.balanceMethod ? 'Planned payment: ' + party.balanceMethod.toUpperCase() : '',
          party.balancePaise === 0 ? 'Paid in full' : party.balancePaise != null ? `Balance to collect: ${formatter.format(party.balancePaise / 100)}` : '',
          party.room ? `Room: ${party.room}` : '',
          party.specialRequest ? `Special request: ${party.specialRequest}` : '',
        ].filter(Boolean);
        if (!lines.length) continue;
        const row = document.createElement('li');
        const name = document.createElement('strong');
        name.textContent = party.name;
        row.append(name);
        for (const line of lines) row.append(document.createElement('br'), line);
        details.push(row);
      }
    }
    el('captainDetailRows').replaceChildren(...details);
    el('captainDetails').hidden = !details.length;
    el('access').hidden = true;
    el('manifest').hidden = false;
    globalThis.rosterVault?.online(data);
    if (typeof navigator !== 'undefined' && navigator.onLine === false) connectivity();
  }

  function closeList() {
    revision++;
    credentials = null;
    manifest = null;
    globalThis.rosterVault?.reset();
    el('waitingOnly').checked = false;
    el('access').reset();
    el('groups').replaceChildren();
    el('captainDetailRows').replaceChildren();
    el('captainDetails').hidden = true;
    el('tripLabel').textContent = '';
    el('total').textContent = '';
    el('manifest').hidden = true;
    el('access').hidden = false;
  }

  async function refresh() {
    if (!credentials || busy) return;
    const requestId = ++revision;
    busy = true;
    try {
      status('Loading pickup list…');
      const result = await pickupApi.request('/rest/v1/rpc/pickup_read_captain_list', credentials);
      if (revision !== requestId) return;
      if (!result) {
        closeList();
        status('That username and password did not open a current departure list.');
        return;
      }
      el('listPassword').value = '';
      render(result);
      status('');
    } catch (error) { if (revision === requestId) status(error.message); }
    finally { busy = false; }
  }

  async function saveBoarding(party, boarded, button) {
    if (!credentials || busy) return;
    const requestId = ++revision;
    busy = true;
    button.disabled = true;
    try {
      status('Saving boarding status…');
      const saved = await pickupApi.request('/rest/v1/rpc/pickup_set_boarded_count', {
        ...credentials, p_boarding_id: party.boardingId, p_boarded: boarded,
      });
      if (revision !== requestId) return;
      if (!saved) {
        status('Boarding status could not be saved. Refresh the list and try again.');
        return;
      }
      party.boarded = boarded;
      render(manifest);
      status('Boarding status saved.');
    } catch (error) {
      if (revision === requestId) status(error.message);
    } finally {
      busy = false;
      button.disabled = false;
    }
  }

  el('waitingOnly').addEventListener('change', () => { if (manifest) render(manifest); });

  el('access').addEventListener('submit', event => {
    event.preventDefault();
    if (busy) return;
    credentials = {p_username: el('username').value.trim(), p_password: el('listPassword').value.trim()};
    refresh();
  });
  el('printRoster')?.addEventListener('click', () => {
    if (!manifest) return;
    const filter = el('waitingOnly');
    const prior = filter.checked;
    filter.checked = false;
    render(manifest);
    try { window.print(); } finally { filter.checked = prior; render(manifest); }
  });
  function connectivity() {
    if (!manifest) return;
    const offline = navigator.onLine === false;
    el('groups').querySelectorAll('button,select,input').forEach(control => {
      if (offline) control.disabled = true;
    });
    status(offline ? 'Offline · Last loaded list is read-only. Keep this tab open.' : 'Reconnecting…');
    if (!offline && !busy) refresh();
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('offline', connectivity);
    window.addEventListener('online', connectivity);
  }
  el('reload').addEventListener('click', refresh);
  el('lock').addEventListener('click', () => { closeList(); status(''); });
  pickupApi.configure().then(() => { el('access').hidden = false; }).catch(error => status(error.message));
})();
