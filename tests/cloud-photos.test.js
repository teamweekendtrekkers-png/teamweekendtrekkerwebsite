const test = require('node:test');
const assert = require('node:assert/strict');
const {photo} = require('../scripts/publish-photos.cjs');

test('publish only public photos',()=>{
  assert.ok(photo('images/gallery/a.jpg'));
  assert.ok(photo('images/device-covers/mobile.png'));
  for (const name of ['trips/payment_qr_123.png','logo.jpg','gallery/../private.png','trips/photo.svg']) {
    assert.equal(photo('images/'+name),false);
  }
});

test('reject unsigned publishing',async()=>{
  const worker = (await import('../scripts/photo-worker.mjs')).default;
  assert.equal((await worker.fetch(new Request('https://example.com/',{method:'PUT'}),{})).status,401);
});

test('retry exact crop locally and avoid subsequent CDN failures',()=>{
  const cdn = 'https://images.teamweekendtrekkers.com/photos/sample.webp';
  const path = 'images/optimized/test.webp';
  let error;
  const window = {IMAGE_MANIFEST:{photo:{webp:[{cdn,path,width:320}]}},addEventListener:(_,fn)=>error=fn};
  const context = {window};
  require('node:vm').runInNewContext(require('node:fs').readFileSync(require.resolve('../js/responsive-images'),'utf8'),context);
  assert.ok(context.ResponsiveImages.attributes('photo').includes(cdn));
  const target = {currentSrc:cdn,removeAttribute:key=>assert.equal(key,'srcset')};
  error({target,stopImmediatePropagation(){}});
  assert.equal(target.src,'/'+path);
  assert.ok(!context.ResponsiveImages.attributes('photo').includes(cdn));
});
