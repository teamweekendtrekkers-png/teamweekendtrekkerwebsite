'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const dates = require('../js/trip-date-utils.js');
const paymentOptions = require('../js/payment-options.js');
function validatePublicConfig(config) {
  if (!config.anonKey && config.enabled === false) return;
  let payload;
  try {payload=JSON.parse(Buffer.from(config.anonKey.split('.')[1], 'base64url').toString());}
  catch {throw new Error('Checkout requires the public anon JWT, never a secret key.');}
  if (payload.role !== 'anon' || payload.ref !== 'vdxunrhcahgkwtzvjjdj') throw new Error('Checkout key must be public and belong to this project.');
}
function emailPhoto(trip) {
  const gallery = Array.isArray(trip.galleryImages) ? trip.galleryImages : [];
  return [gallery.includes(trip.emailPhoto) && trip.emailPhoto, ...gallery, trip.image]
    .find(p => typeof p==='string' && /^images\/[\w./ -]+\.(?:jpg|jpeg|png|webp)$/i.test(p) && !p.includes('..')) || 'images/logo.jpg';
}
function buildCatalog(root, mail) {
  validatePublicConfig(JSON.parse(fs.readFileSync(path.join(root, 'js/booking-config.json'), 'utf8')));
  const context = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(root, 'js/trips-data.js'), 'utf8') + '\nthis.catalogTrips = tripsData; this.pickupDefaults = typeof commonPickupPoints === "undefined" ? [] : commonPickupPoints;', context, {timeout: 2000});
  const trips = {};
  for (const [id, trip] of Object.entries(context.catalogTrips)) {
    const price = Number(String(trip.price).replace(/[^\d.]/g, ''));
    if (!Number.isFinite(price) || price < 0) throw new Error('Invalid price for ' + id);
    const maxTravellers = trip.maxTravellers ?? 50;
    if (!Number.isInteger(maxTravellers) || maxTravellers < 1 || maxTravellers > 50) throw new Error('Invalid traveller limit for ' + id);
    const pickupPoints = dates.pickupPoints(trip, context.pickupDefaults).map(point => point.name.trim());
    if (mail) mail[id] = {
      departureTime: trip.departureTime || '', returnTime: trip.returnTime || '',
      photo: encodeURI(emailPhoto(trip)), slug: trip.publicSlug || id,
      stops: dates.pickupPoints(trip, context.pickupDefaults).map(p => ({
        name:p.name.trim(), map:(p.mapLink || '').trim()
      }))
    };
    trips[id] = {maxTravellers, pickupPoints, title: trip.title.trim(), location: trip.location || '', price, active: trip.isActive !== false,
      departures: (trip.availableDates || []).filter(label => ![...(trip.closedDepartures || []),...(trip.soldOutDepartures || [])].includes(dates.parseTripDateRange(label)?.key)).map(label => {
        const range = dates.parseTripDateRange(label);
        if (!range) throw new Error('Invalid departure for ' + id + ': ' + label);
        const left = dates.seatsLeft(trip,range.key);
        return {label, ...(left===undefined?{}:{seatsLeft:left}), ...dates.departurePricing(trip, label), date: range.startKey, dateKey: range.key, cutoff: dates.bookingCutoff(trip, range).toISOString()};
      })};
  }
  const commerce = JSON.parse(fs.readFileSync(path.join(root, 'js/commerce-config.json'), 'utf8'));
  return {version: 1, trips, payment: paymentOptions.normalize(commerce.payment), showCoupons: commerce.showCoupons !== false, coupons: commerce.coupons || []};
}
if (require.main === module) {
  const root = path.resolve(__dirname, '..');
  const mail = {};
  fs.writeFileSync(path.join(root, 'js/booking-catalog.json'), JSON.stringify(buildCatalog(root,mail)) + '\n');
  fs.writeFileSync(path.join(root, 'js/email-catalog.json'), JSON.stringify(mail) + '\n');
  console.log('Built booking catalogue from current trip and coupon settings.');
}
module.exports = {buildCatalog, validatePublicConfig,emailPhoto};
