const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
 const b=await chromium.launch(process.env.CHROME_CHANNEL?{channel:process.env.CHROME_CHANNEL}:{});
 try{
 for(const width of [320,360,768,1280]){
 const p=await b.newPage({viewport:{width,height:800}});
 let enabled=false,posts=0;
 await p.route('**/*',async r=>{
 const u=new URL(r.request().url());
 if(u.pathname.endsWith('/config.json'))return r.fulfill({json:{url:'https://demo.supabase.co',key:'sb_publishable_demo'}});
 if(u.hostname==='demo.supabase.co'){
 if(r.request().method()==='POST'){
 const payload=r.request().postDataJSON();
 assert.deepEqual(payload.p_checks,Array(5).fill(true));assert.equal(payload.p_accept,true);posts++;
 return r.fulfill({json:true});
 }
 return r.fulfill({json:[{ack_enabled:enabled,title:'Gokarna New Year',departure_date:'2026-12-30',ack_version:2,ack_points:Array(5).fill('Please read this sample point before continuing.')} ]});
 }
 return r.fulfill({path:path.join(__dirname,'..',u.pathname)});
 });
 await p.goto('https://local.test/pickup/acknowledge.html?trip=demo');
 await p.getByText(/not open/).waitFor();
 enabled=true;await p.reload();
 await p.emulateMedia({reducedMotion:'reduce'});
 assert.equal(await p.locator('#points input:visible').count(),0);
 assert.doesNotMatch(await p.innerText('#date'),/version/i);
 await p.click('#topic-0');
 await p.locator('#points input').first().check();
 assert.equal(await p.locator('#topic-1').getAttribute('aria-expanded'),'true');
 await p.click('#jump');
 assert.equal(await p.locator('#topic-1').evaluate(e=>document.activeElement===e),true);
 assert.equal(await p.innerText('#count'),'1 of 5 confirmed');
 await p.fill('#name','Example');await p.fill('#phone','9000000001');
 await p.click('#send');assert.equal(posts,0);
 for(let i=1;i<5;i++)await p.locator('#points input').nth(i).check();
 assert.equal(await p.innerText('#count'),'5 of 5 confirmed');
 await p.click('#topic-0');
 assert.equal(await p.locator('#points input').first().isChecked(),true);
 await p.check('#accept');
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
 await p.click('#send');await p.waitForSelector('#receipt');assert.equal(posts,1);
 const [file]=await Promise.all([p.waitForEvent('download'),p.click('#download')]);
 assert.match(file.suggestedFilename(),/acknowledgement-demo.txt/);
 await p.close();console.log(width,'passed');
 }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
