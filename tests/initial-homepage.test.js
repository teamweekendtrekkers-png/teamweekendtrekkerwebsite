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