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

test('linked headlines follow published name changes, including older Varkala drafts',()=>{
  const c={id:'varkala-january-2027',title:'Old headline',buttonUrl:'trips/beach/'};
  const trips={kerala:{publicSlug:'beach',title:'First name'}};
  assert.equal(api.linkedCampaign(c,trips).title,'First name');
  trips.kerala.title='Kochi & Varkala 🌅';
  trips.kerala.publicSlug='coast';
  trips.kerala.previousSlugs=['beach'];
  assert.equal(api.linkedCampaign(c,trips).title,'Kochi & Varkala 🌅');
  assert.equal(api.linkedCampaign(c,trips).buttonUrl,'trips/coast/');
  const other=api.linkedCampaign({...c,id:'other',title:'',buttonUrl:'trips/kerala/?date=1'},trips);
  assert.equal(other.title,trips.kerala.title);
  assert.equal(other.buttonUrl,'trips/coast/?date=1');
  assert.equal(api.linkedCampaign(c,{}),null);
  assert.equal(api.linkedCampaign({...c,id:'new-year-2027'},trips).title,'Old headline');
});
