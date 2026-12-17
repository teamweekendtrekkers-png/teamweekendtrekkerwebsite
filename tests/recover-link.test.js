const test = require('node:test');
const assert = require('node:assert/strict');
const match = require('../js/recover-link');
const {readTripsData} = require('../scripts/generate-trip-pages');
const {clean} = require('../js/journey-analytics');
const links = Object.create(null);
const trips = Object.entries(readTripsData(require('node:path').resolve(__dirname,'..')));
for (const [id,trip] of trips) {
  const slug = trip.publicSlug || id;
  for (const key of [slug,id,...(trip.previousSlugs||[])]) links[key] = [slug,id];
}
test('every published slug and alias recovers to its own trip', () => {
  assert.ok(trips.length);
  for (const [key,[slug,id]] of Object.entries(links)) {
    const target = '/trips/'+slug+'/';
    for (const variant of [key+'/%20',key+'%E2%80%8B',key.toUpperCase()+'.html',key+'/.',key+',',key+'//index.html']) {
      assert.deepEqual(match('/Trips/'+variant,links),{target,id});
    }
    assert.equal(match(target,links),null);
  }
});
test('unrecognized, malformed or external input stays on the fallback page', () => {
  for (const path of ['/trips/bad%zz','/trips/constructor','/trips/__proto__','/trips/missing','/trips/https://other.test','/pickup/list.html','/trips/abc%2F..%2Ftheyyam-experience/']) {
    assert.equal(match(path,links),null);
  }
});
test('recovery metrics accept trip IDs and omit raw addresses', () => {
  assert.equal(clean('link_recovered','kannur-theyyam').trip,'kannur-theyyam');
  assert.equal(clean('link_unmatched','/trips/missing?name=private').trip,null);
});
