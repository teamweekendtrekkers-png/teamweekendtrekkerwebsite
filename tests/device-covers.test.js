const { test } = require('node:test');
const assert = require('node:assert/strict');
const { deviceSources } = require('../js/responsive-images');

test('device covers only emit sources for configured safe slots', () => {
  const markup = deviceSources({
    coverSmallPhone: 'images/device-covers/small-phone/example/cover.png',
    coverTablet: 'images/tablet.jpg',
    coverDesktop: 'images/../unsafe.png',
  }, {}, { 'images/tablet.jpg': { webp: [{ path: 'images/tablet-640.webp', width: 640 }] } });
  assert.match(markup, /media="\(width &lt; 390px\)" srcset="images\/device-covers\/small-phone\/example\/cover\.png"/);
  assert.match(markup, /images\/tablet-640\.webp 640w/);
  assert.doesNotMatch(markup, /unsafe|1100px\)".*unsafe/);
  assert.equal(deviceSources({image: 'images/default.jpg'}), '');
});

test('deferred cards keep device sources inactive until the card approaches view', () => {
  const markup = deviceSources({coverLargePhone: 'images/Large phone.png'}, {deferred: true});
  assert.match(markup, /data-deferred-srcset="images\/Large%20phone\.png"/);
  assert.doesNotMatch(markup, / srcset=/);
});
