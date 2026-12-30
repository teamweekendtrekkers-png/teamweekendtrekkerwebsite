const {test}=require('node:test');
const assert=require('node:assert/strict');
const {primeHomepage}=require('../scripts/prepare-homepage');
const {normalize}=require('../js/homepage-settings');
const html=require('node:fs').readFileSync(require.resolve('../index.html'),'utf8');
test('first paint reserves only enabled stories, trust and the first trip without stale pricing',()=>{
 const config=normalize({version:1,storyHighlights:{enabled:true,items:[{name:'A < B',image:'images/logo.jpg',url:'https://www.instagram.com/stories/highlights/123/'}]}});
 const out=primeHomepage(html,config,{}, {id:'demo',title:'<unsafe>',image:'images/logo.jpg',price:'999999'});
 assert.match(out,/A &lt; B/);
 assert.match(out,/data-initial-trip="demo"/);
 assert.match(out,/&lt;unsafe&gt;/);
 assert(!out.includes('999999'));
 assert(!out.includes('class="hero-trust" hidden'));
 config.storyHighlights.enabled=false;
 config.sections.reviews.enabled=false;
 assert.equal(primeHomepage(html,config,{},null),html);
});
test('homepage discovers photos early and only inlines self-contained styles',t=>{
 const fs=require('node:fs'),path=require('node:path');
 const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'twt-home-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 for(const dir of ['css','js'])fs.mkdirSync(path.join(root,dir));
 fs.copyFileSync(require.resolve('../js/homepage-config.json'),path.join(root,'js/homepage-config.json'));
 const file=path.join(root,'index.html');
 for(const css of ['body{color:green}','body{background:url(../images/test.jpg)}']){
  fs.writeFileSync(file,'<head><link rel="stylesheet" href="css/test.css"></head>');
  fs.writeFileSync(path.join(root,'css/test.css'),css);
  require('../scripts/prepare-homepage').prepare(root);
  const output=fs.readFileSync(file,'utf8');
  if(css.includes('url('))assert.match(output,/href="css\/homepage-bundle-/);
  else {
   assert(output.indexOf('homepage-styles')>output.indexOf('INITIAL_HOMEPAGE_START'));
   assert(output.includes(css));
  }
 }
});

test('inline only one shared, small phone photo and respect individual device crops',t=>{
 const {phonePreview}=require('../scripts/prepare-homepage');
 const fs=require('node:fs'),path=require('node:path');
 const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'twt-phone-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const file='images/optimized/photo-640.avif';
 fs.mkdirSync(path.join(root,'images/optimized'),{recursive:true});
 const trip={cardCoverSmallPhone:'shared',cardCoverLargePhone:'shared'};
 const manifest={shared:{avif:[{width:640,path:file}]}};
 assert.equal(phonePreview(root,trip,manifest),'');
 fs.writeFileSync(path.join(root,file),'sample');
 assert.equal(phonePreview(root,trip,manifest),'data:image/avif;base64,c2FtcGxl');
 assert.equal(phonePreview(root,{...trip,cardCoverLargePhone:'other'},manifest),'');
 fs.writeFileSync(path.join(root,file),Buffer.alloc(40961));
 assert.equal(phonePreview(root,trip,manifest),'');
});

test('laptop and wide preloads use the desktop crop at separate resolutions',t=>{
 const fs=require('node:fs'),path=require('node:path');
 const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'twt-screen-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 for(const dir of ['css','js'])fs.mkdirSync(path.join(root,dir));
 const config=structuredClone(require('../js/homepage-config.json'));
 config.homeLayout='explorer';
 config.hero.deviceImages={coverDesktop:'images/trips/desktop.jpg'};
 fs.writeFileSync(path.join(root,'js/homepage-config.json'),JSON.stringify(config));
 fs.writeFileSync(path.join(root,'css/explorer.css'),'');
 const data={'images/trips/desktop.jpg':{avif:[960,1600].map(width=>({width,path:'images/optimized/desktop-'+width+'.avif'}))}};
 fs.writeFileSync(path.join(root,'js/image-manifest.js'),'window.IMAGE_MANIFEST = '+JSON.stringify(data)+';');
 const file=path.join(root,'index.html');
 fs.writeFileSync(file,'<head></head><section class="hero homepage-discovery-ready"></section>');
 require('../scripts/prepare-homepage').prepare(root);
 const output=fs.readFileSync(file,'utf8');
 assert.match(output,/1100px <= width <= 1440px\)" href="images\/optimized\/desktop-960.avif/);
 assert.match(output,/width > 1440px\)" href="images\/optimized\/desktop-1600.avif/);
});
