const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs');const api=require('../js/festival-popup');const config=JSON.parse(fs.readFileSync(require('path').join(__dirname,'../js/homepage-config.json'))).festival;
test('homepage campaign can be switched on or off and uses a library image',()=>{
  assert.equal(typeof config.enabled,'boolean');
  for(const enabled of [true,false])assert.equal(api.normalize({...config,enabled}).enabled,enabled);
  assert.ok(fs.existsSync(require('path').join(__dirname,'..',config.image)));
});
test('festival rejects external images and executable or traversing links',()=>{for(const image of ['https://external.test/image.jpg','images/../secret','javascript:alert(1)'])assert.equal(api.normalize({...config,image}),null);for(const buttonUrl of ['javascript:alert(1)','https://external.test','trips/../checkout.html'])assert.equal(api.normalize({...config,buttonUrl}),null);});
test('festival requires valid schedule and bounds delay',()=>{assert.equal(api.normalize({...config,endsAt:'bad'}),null);assert.equal(api.normalize({...config,endsAt:config.startsAt}),null);assert.equal(api.normalize({...config,delaySeconds:100}).delaySeconds,60);});
test('festival survives shared homepage normalization',()=>{const settings=require('../js/homepage-settings');const all=JSON.parse(fs.readFileSync(require('path').join(__dirname,'../js/homepage-config.json')));assert.deepEqual(settings.normalize(all).festival,config);});

test('festival fireworks animation is accepted',()=>{assert.equal(api.normalize({...config,animation:'fireworks'}).animation,'fireworks');});
