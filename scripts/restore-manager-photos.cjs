// Only on a cache miss, in the disposable Pages checkout.
const fs = require('node:fs/promises');
const {createHash} = require('node:crypto');

async function restore(file, cache) {
  const digest = file.match(/(?:\/|_)r2-([a-f0-9]{64})\.jpg$/)?.[1];
  if (!digest) return;
  const target = cache+'/manager-'+digest+'.jpg';
  let bytes = await fs.readFile(target).catch(()=>null);
  if (!bytes) {
    const response = await fetch('https://images.teamweekendtrekkers.com/manager/'+digest+'.jpg',
      {redirect:'error',signal:AbortSignal.timeout(10000)});
    if (!response.ok) throw Error('Photo HTTP '+response.status);
    bytes = Buffer.from(await response.arrayBuffer());
  }
  if (createHash('sha256').update(bytes).digest('hex') !== digest) throw Error('Photo checksum mismatch');
  await fs.writeFile(target,bytes);
  await fs.writeFile(file,bytes);
}
async function main() {
  const cache=process.env.OPTIMIZED_IMAGE_CACHE;
  await fs.mkdir(cache,{recursive:true});
  const queue=(await fs.readdir('images',{recursive:true})).filter(f=>f.endsWith('.jpg'));
  await Promise.all(Array.from({length:5},async()=>{
    while(queue.length) {
      const file='images/'+queue.pop();
      await restore(file,cache).catch(e=>console.warn('::warning::Using GitHub preview for '+file+' ('+e.message+')'));
    }
  }));
}
module.exports={restore};
if(require.main===module && process.env.GITHUB_ACTIONS==='true') main().catch(e=>{console.error(e);process.exitCode=1;});
