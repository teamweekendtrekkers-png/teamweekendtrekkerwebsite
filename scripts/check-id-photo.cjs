const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined});
 try{
 const p=await browser.newPage({viewport:{width:360,height:780}});
 p.setDefaultTimeout(4000);
 await p.setContent('<div id="identity"></div><div id="row"></div>');
 await p.addScriptTag({path:'pickup/identity.js'});
 await p.evaluate(async()=>{
   let image;
   window.pickupApi={request:async(path,a)=>{
     if(path.endsWith('view_identity'))return {image};
     if(a.p_pos===1)image=a.p_image;
     return image?[1]:[];
   }};
   await pickupIdentity.upload('demo','demo',['First','Second']);
   pickupIdentity.viewer(document.getElementById('row'),'demo',['Second']);
 });
 const sample=await p.screenshot({type:'png'});
 await p.locator('input').nth(1).setInputFiles({name:'sample.png',mimeType:'image/png',buffer:sample});
 await p.getByText('Upload ID photo').last().click();
 await p.getByText('Photo uploaded',{exact:true}).waitFor();
 await p.locator('summary').click();await p.getByText('View ID · Second').click();
 assert.ok(await p.locator('dialog img').evaluate(async img=>{await img.decode();return img.naturalWidth===360;}));
 await p.getByText('Close').click();
 p.on('dialog',d=>d.accept());await p.locator('button:visible').filter({hasText:'Remove photo'}).click();
 await p.getByText('No photo uploaded',{exact:true}).nth(1).waitFor();
 await p.evaluate(async()=>{
   const photo=await new Promise(resolve=>document.createElement('canvas').toBlob(resolve));
   await pickupIdentity.upload('demo','demo',['First','Second'],[undefined,photo]);
 });
 assert.equal(await p.getByText('Photo uploaded',{exact:true}).count(),1);
 console.log('Photo upload, viewing and removal passed');
 }finally{await browser.close();}
})()
