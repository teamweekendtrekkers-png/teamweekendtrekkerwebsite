const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const server=require('node:http').createServer((req,res)=>{
  const file=req.url.split('?')[0].slice(1);
  if(!/^(list.html|list.js|identity.js|offline.js|api.js|password-toggle.js|pickup.css|sw.js)$/.test(file)){
    res.writeHead(404);return res.end();
  }
  res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'text/html');
  res.end(file==='api.js'?`window.pickupApi={configure:async()=>{},request:async()=>({title:'Sample',date:'2099-01-01',stops:[{name:'Stop',parties:[{name:'Dummy traveller',people:1,phone:'0000000000',specialRequest:'confidential',boardingId:'sample',boarded:0}]}]})}`:fs.readFileSync('pickup/'+file));
});
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined});
 try {
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const url='http://127.0.0.1:'+server.address().port+'/list.html';
  const context=await browser.newContext();
  context.setDefaultTimeout(8000);
  let page=await context.newPage();
  await page.goto(url);
  await page.fill('#username','sampleuser');
  await page.fill('#listPassword','samplepassword');
  await page.click('#access button:not([type])');
  await page.click('#saveOffline');
  const unlock=async phrase=>{await page.fill('#phrase',phrase);await page.click('#snapshotAction');};
  await unlock('sample offline phrase');
  await page.getByText(/Saved until/).waitFor();
  assert.doesNotMatch(await page.evaluate(()=>JSON.stringify(localStorage)),/Dummy|samplepassword|confidential|sample offline phrase/);
  await context.setOffline(true);
  await page.close();
  page=await context.newPage();
  await page.goto(url);
  await unlock('incorrect phrase');
  await page.getByText(/Unable to unlock/).waitFor();
  assert.equal(await page.textContent('#savedRows'),'');
  await unlock('sample offline phrase');
  await page.locator('#savedRows a').waitFor();
  assert.match(await page.textContent('#savedRows'),/Dummy traveller/);
  assert.doesNotMatch(await page.textContent('#savedRows'),/confidential/);
  assert.equal(await page.locator('#savedRows button').count(),0);
  await page.fill('#savedRows input','absent');
  assert(await page.locator('#savedRows a').isHidden());
  await page.fill('#savedRows input','dummy');
  assert(await page.locator('#savedRows a').isVisible());
  await page.click('#hideRows');
  assert.equal(await page.textContent('#savedRows'),'');
  page.on('dialog',d=>d.accept());
  const snapshot=await page.evaluate(()=>localStorage.getItem('twt-captain-offline-v1'));
  await page.click('#forget');
  await page.locator('#snapshot').waitFor({state:'hidden'});
  assert.equal(await page.evaluate(()=>localStorage.length),0);
  await page.evaluate(value=>localStorage.setItem('twt-captain-offline-v1',value),snapshot);
  await page.clock.setFixedTime(new Date(Date.now()+86401000));
  await page.reload();
  assert(await page.locator('#snapshot').isHidden());
  assert.equal(await page.evaluate(()=>localStorage.length),0);
  console.log('Offline reopening, encryption, lock and removal passed');
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
