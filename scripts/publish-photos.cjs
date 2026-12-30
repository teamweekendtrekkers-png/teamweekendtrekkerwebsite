// Run only in the disposable Pages checkout. The repository retains full originals.
const fs = require('node:fs/promises');
const {createHash} = require('node:crypto');
const sharp = require('sharp');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const origin = 'https://images.teamweekendtrekkers.com/';
const publisher = 'https://twt-photo-publisher.teamweekendtrekkers.workers.dev/';
const photo = name => /^images\/(?:gallery|trips|device-covers)\/[\w./ -]+\.(?:jpe?g|webp|png)$/i.test(name)
  && !name.includes('..') && !/payment|qr[_-]|[_-]qr|upi[-_]/i.test(name);

async function compact(file, cache) {
  const input = await fs.readFile(file);
  if (input.length < 180000) return;
  const saved = cache + '/fallback-v2-' + hash(input) + '.bin';
  let result = await fs.readFile(saved).catch(()=>null);
  if (!result) {
    const image = sharp(input).rotate().resize(1600,1600,{fit:'inside',withoutEnlargement:true});
    if ((await image.metadata()).pages > 1) return;
    result = await image.jpeg({quality:80,force:false}).png({palette:true,quality:90,force:false}).toBuffer();
    if (result.length >= input.length) return;
    // Identical photos can share this key across concurrent workers.
    const temp = saved + '.' + require('node:crypto').randomUUID();
    await fs.writeFile(temp,result);
    await fs.rename(temp,saved);
  }
  await fs.writeFile(file,result);
}

async function send(item, token) {
  if (!/^images\/optimized\/[\w-]+\.webp$/.test(item.path)) throw Error('Invalid derivative');
  const bytes = await fs.readFile(item.path);
  const key = 'photos/' + hash(bytes) + '.webp';
  const request = (method, body) => fetch(publisher+key,{
    method, body, headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(15000)
  });
  const head = await request('HEAD');
  if (head.status === 404) {
    const upload = await request('PUT',bytes);
    if (upload.status !== 201) throw Error('Upload HTTP '+upload.status);
  } else if (!head.ok) throw Error('Publisher HTTP '+head.status);
  item.cdn = origin+key;
}

async function publish(manifest) {
  const url = new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);
  url.searchParams.set('audience','twt-photo-publisher');
  const {value} = await (await fetch(url,{headers:{Authorization:'Bearer '+process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN},signal:AbortSignal.timeout(10000)})).json();
  if (!value) throw Error('Missing deployment token');
  const queue = Object.entries(manifest).filter(([name])=>photo(name)).flatMap(([,m])=>m.webp);
  // Reuse immutable, content-addressed receipts from the previous build.
  const receiptFile = process.env.OPTIMIZED_IMAGE_CACHE + '/published.json';
  const prior = new Set(JSON.parse(await fs.readFile(receiptFile,'utf8').catch(()=>'[]')));
  const pending = [];
  for (const item of queue) {
    const cdn = origin+'photos/'+hash(await fs.readFile(item.path))+'.webp';
    if (prior.has(cdn)) item.cdn=cdn;
    else pending.push(item);
  }
  console.log('Unchanged Cloudflare photos:',queue.length-pending.length);
  const total = pending.length;
  if (total) {
  const sample = pending.pop();
  await send(sample,value);
  const check = await fetch(sample.cdn,{signal:AbortSignal.timeout(15000)});
  if (!check.ok || !sample.cdn.endsWith(hash(Buffer.from(await check.arrayBuffer()))+'.webp')) throw Error('Public image verification failed');
  let errors = 0;
  const deadline = Date.now()+150000;
  await Promise.all(Array.from({length:8},async()=>{
    while (pending.length && errors < 5 && Date.now()<deadline) {
      try { await send(pending.pop(),value); } catch { errors++; }
    }
  }));
  console.log('Cloudflare photos published:',total-pending.length-errors,'of',total);
  if (errors || pending.length) console.warn('::warning::Remaining photos use local copies');
  }
  if (queue.every(i=>i.cdn) && process.env.GITHUB_ENV) await fs.appendFile(process.env.GITHUB_ENV,'PHOTOS_COMPLETE=yes\n');
  await fs.writeFile(receiptFile,JSON.stringify(queue.map(i=>i.cdn).filter(Boolean)));
  await fs.writeFile('js/image-manifest.js','window.IMAGE_MANIFEST = '+JSON.stringify(manifest)+';\n');
}

async function main() {
  if (process.env.GITHUB_ACTIONS !== 'true') throw Error('Requires disposable CI checkout');
  const manifest = JSON.parse((await fs.readFile('js/image-manifest.js','utf8')).match(/window\.IMAGE_MANIFEST = (\{.*\});/)[1]);
  // Cloud uploads read only optimized derivatives. Compact originals concurrently.
  const uploads = publish(manifest).catch(e=>console.warn('::warning::Using local photos. '+e.message));
  const files = [];
  for (const dir of ['gallery','trips','device-covers']) {
    for (const name of await fs.readdir('images/'+dir,{recursive:true})) {
      const file = 'images/'+dir+'/'+name;
      if (photo(file)) files.push(file);
    }
  }
  await Promise.all([uploads, ...Array.from({length:3},async()=>{
    while (files.length) {
      const file = files.pop();
      await compact(file,process.env.OPTIMIZED_IMAGE_CACHE).catch(()=>console.warn('Keeping original',file));
    }
  })]);
}
module.exports = {photo, compact, send};
if (require.main === module) main().catch(e=>{console.error(e);process.exitCode=1;});

