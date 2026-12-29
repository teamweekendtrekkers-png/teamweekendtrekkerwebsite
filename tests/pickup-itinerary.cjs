const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const read = file => fs.readFileSync(require.resolve('../' + file), 'utf8');
const src = read('pickup/pickup.js');
const fn = src.slice(src.indexOf('function linkTripDetails'), src.indexOf('const money ='));
const data = vm.runInNewContext(read('js/trips-data.js') + '\ntripsData', {window:{}, console});
function check(departureTitle, itineraryUrl, tripsData = data) {
  const link = {href:'/trips.html'};
  const document = {createElement: () => ({addEventListener(_, cb){this.load = cb;}}),
    head: {append(script){script.load();}}};
  vm.runInNewContext(fn + '\nlinkTripDetails()', {tripDetailsRequested:false, slug:'demo', departureTitle,
    itineraryUrl, URL, byId:()=>link, document, tripsData});
  return link.href;
}
const title = '1st Jan- 2027-Theyyam Experience - Kannur & Thalassery';
const url = 'https://example.org/details?q=1#itinerary';
assert.equal(check(title, url), url);
assert.equal(check(title, null), '/trips/theyyam-experience/');
assert.equal(check(title, 'javascript:alert(1)'), check(title));
assert.equal(check(title, 'https://user:pass@example.org'), check(title));
assert.equal(check('Unknown'), '/trips.html');
assert.equal(check('Demo', null, {one:{title:'Demo'}, two:{title:'Demo'}}), '/trips.html');
assert.match(check('30th Dec 2026-🎉 New Year 2027 – Gokarna Beach & Cruise Party Trip'), /^\/trips\//);
