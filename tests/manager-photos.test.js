const test = require('node:test');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {restore} = require('../scripts/restore-manager-photos.cjs');
const fs = require('node:fs/promises');

test('repository approval and matching bytes are both required for Manager uploads',async t=>{
  const worker = (await import('../scripts/manager-photos.mjs')).default;
  const bytes = Buffer.from([255,216,255,1,2,3]);
  const hash = createHash('sha256').update(bytes).digest('hex');
  const path='images/trips/trip_r2-'+hash+'.jpg';
  const request = body=>new Request('https://example.org/'+path,{method:'PUT',headers:{'content-length':String(body.length)},body});
  const put=t.mock.fn();
  const env={PHOTOS:{head:async()=>null,put}};
  const fetch=t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:404}));
  assert.equal((await worker.fetch(request(bytes),env)).status,403);
  fetch.mock.mockImplementation(async()=>new Response(null,{headers:{'content-type':'image/jpeg'}}));
  assert.equal((await worker.fetch(request(Buffer.concat([bytes,bytes])),env)).status,400);
  assert.equal(put.mock.callCount(),0);
  assert.equal((await worker.fetch(request(bytes),env)).status,201);
  assert.equal(put.mock.calls[0].arguments[0],'manager/'+hash+'.jpg');
  const dir = await fs.mkdtemp(require('node:os').tmpdir()+'/twt-restore-');
  const file = dir+'/trip_r2-'+hash+'.jpg';
  try {
    await fs.writeFile(file,'preview');
    fetch.mock.mockImplementation(async()=>new Response('wrong'));
    await assert.rejects(restore(file,dir),/checksum/);
    assert.equal(await fs.readFile(file,'utf8'),'preview');
    fetch.mock.mockImplementation(async()=>new Response(bytes));
    await restore(file,dir);
    assert.deepEqual(await fs.readFile(file),bytes);
  } finally {await fs.rm(dir,{recursive:true,force:true});}
});
