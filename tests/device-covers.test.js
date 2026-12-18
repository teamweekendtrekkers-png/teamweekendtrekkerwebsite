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

test('homepage normalization keeps safe covers for each placement', () => {
  const settings = require('../js/homepage-settings');
  const actual = settings.normalize({
    version: 1,
    hero: {
      deviceImages: { coverSmallPhone: 'images/small.png', coverDesktop: 'images/../bad.png' },
      collage: { left: { coverTablet: 'images/tablet.jpg' } },
    },
    storyHighlights: { enabled: true, items: [{
      name: 'Trips', image: 'images/story.png',
      url: 'https://www.instagram.com/stories/highlights/123/',
      deviceImages: { coverLargePhone: 'images/story-phone.png' },
    }] },
  });
  assert.deepEqual(actual.hero.deviceImages, { coverSmallPhone: 'images/small.png' });
  assert.deepEqual(actual.hero.collage, { left: { coverTablet: 'images/tablet.jpg' } });
  assert.equal(actual.storyHighlights.items[0].deviceImages.coverLargePhone, 'images/story-phone.png');
  const {deviceImage} = require('../js/responsive-images');
  const small = { matchMedia: query => ({ matches: query === '(width < 390px)' }) };
  const desktop = { matchMedia: query => ({ matches: query === '(width >= 1100px)' }) };
  assert.equal(deviceImage(actual.hero.deviceImages, small), 'images/small.png');
  assert.equal(deviceImage(actual.hero.deviceImages, desktop), '');
});

test('card and page overrides fall back independently for each device', () => {
  const covers = {coverDesktop:'images/common.jpg',cardCoverDesktop:'images/card.jpg',
    pageCoverDesktop:'images/page.jpg',coverTablet:'images/tablet.jpg',pageCoverTablet:'../unsafe.png'};
  const card = deviceSources(covers,{placement:'card'});
  const page = deviceSources(covers);
  assert.ok(card.includes('card.jpg') && !card.includes('page.jpg'));
  assert.ok(page.includes('page.jpg') && !page.includes('card.jpg'));
  assert.ok([card,page].every(html=>html.includes('tablet.jpg')&&!html.includes('unsafe')));
  delete covers.cardCoverDesktop;
  assert.ok(deviceSources(covers,{placement:'card'}).includes('common.jpg'));
});
