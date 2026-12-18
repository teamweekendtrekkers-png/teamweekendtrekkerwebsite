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
