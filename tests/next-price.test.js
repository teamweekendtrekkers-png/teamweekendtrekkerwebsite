const test = require('node:test');
const assert = require('node:assert/strict');
const dates = require('../js/trip-date-utils');
const brochure = require('../js/trip-brochure');
const referenceDate = new Date('2026-12-19T05:00:00Z');
const holiday = 'Dec 24-26, 2026', regular = 'Jan 8-10, 2027';
const trip = {
    id: 'fare-test', title: 'Test', price: '₹5,999', originalPrice: 6499,
    availableDates: [regular, holiday],
    departurePricing: {'2026-12-24/2026-12-26': {price:6499}}
};
test('Default follows the earliest open date and rolls over to the ordinary fare', () => {
    assert.equal(dates.displayPrice(trip, null, referenceDate),'₹6,499');
    for (const field of ['soldOutDepartures','closedDepartures']) {
        assert.equal(dates.displayPrice({...trip,[field]:Object.keys(trip.departurePricing)},null,referenceDate),'₹5,999');
    }
    assert.equal(dates.displayPrice(trip,null,new Date('2026-12-29')),'₹5,999');
    assert.equal(trip.price,'₹5,999');
});
test('Brochure uses next fare, respects a regular date selection and hides false savings', () => {
    const model = brochure.buildModel(trip,{referenceDate});
    assert.equal(model.cover.price,6499);
    assert.equal(model.cover.originalPrice,null);
    assert.ok(model.blocks.some(b=>b.text.includes('₹6,499 / person')));
    assert.ok(model.blocks.some(b=>b.text.includes('₹5,999 / person')));
    assert.equal(brochure.buildModel(trip,{referenceDate,selectedDate:regular}).cover.price,5999);
});
