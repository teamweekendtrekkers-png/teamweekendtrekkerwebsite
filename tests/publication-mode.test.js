const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {classify} = require('../scripts/publication-mode.cjs');
const trip = ['M','js/trips-data.js'];
const image = ['A','images/device-covers/desktop/kannur/cover.png'];
const message = 'Upload device cover for kannur';

test('only Manager additions are staged until content publication',()=>{
  assert.equal(classify([image],null,message),'stage');
  assert.equal(classify([image],null,'Publish new photo'),'quick');
  assert.equal(classify([image,trip],(name,current)=>'const tripsData={price:'+(current?500:400)+'}',message),'quick');
  assert.equal(classify([image,['M','index.html']],null,message),'full');
  assert.equal(classify([['D',image[1]]],null,message),'full');
});

test('catalogue edits preserve code and cannot bypass full validation',()=>{
  const read=(name,current)=>fs.readFileSync(name,'utf8')+(current?'\n// published':'');
  assert.equal(classify([trip,['M','js/featured-trips.js']],read,''),'quick');
  assert.equal(classify([trip],(name,current)=>read(name,current)+(current?'\nrun();':''),''),'full');
  assert.equal(classify([trip],(_,current)=>current?'const tripsData={a:run()}':'const tripsData={a:1}',''),'full');
  assert.equal(classify([trip,['M','js/payment-options.js']],read,''),'full');
  assert.equal(classify([['M','js/commerce-config.json']],name=>fs.readFileSync(name,'utf8'),''),'quick');
});
