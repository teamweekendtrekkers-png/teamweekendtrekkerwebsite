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
test('scheduled banner switches exactly at the end and respects master switch',()=>{
 const nextBanner={...config,id:'auto-trip-coast',enabled:true,endsAt:'2027-01-13T22:00:00+05:30'};
 const first={...config,id:'first',enabled:true,startsAt:'2026-12-01T00:00:00Z',endsAt:'2026-12-30T22:00:00+05:30',nextBanner};
 const end=Date.parse(first.endsAt);
 assert.equal(api.scheduledCampaign(first,end-1).id,'first');
 assert.equal(api.scheduledCampaign(first,end).id,nextBanner.id);
 assert.equal(api.scheduledCampaign(first,Date.parse(nextBanner.endsAt)),null);
 assert.equal(api.scheduledCampaign({...first,enabled:false},end),null);
 assert.equal(api.scheduledCampaign({...first,nextBanner:null},end),null);
});

test('automatic campaign follows published details and future open departures only',()=>{
  const dates=require('../js/trip-date-utils');
  const c={...config,id:'auto-trip-coast',buttonUrl:'trips/coast/',endsAt:'2027-12-31T00:00:00Z'};
  const coast={title:'New name',publicSlug:'new-link',image:'images/new.jpg',departureTime:'20:00',
    availableDates:['Jan 15-17, 2027','Jan 1-3, 2027','Jan 8-10, 2027'],
    soldOutDepartures:['2027-01-01/2027-01-03'],seatCounts:'{"2027-01-08/2027-01-10":0}'};
  const run=()=>api.linkedCampaign(c,{coast},dates,new Date('2027-01-01T00:00:00Z'));
  const banner=run();
  assert.equal(banner.title,coast.title);
  assert.equal(banner.image,coast.image);
  assert.equal(banner.buttonUrl,'trips/new-link/');
  assert.equal(banner.festival,'Jan 15-17, 2027');
  assert.equal(banner.countdownAt,'2027-01-15T14:30:00.000Z');
  coast.closedDepartures=['2027-01-15/2027-01-17'];
  assert.equal(run(),null);
});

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
