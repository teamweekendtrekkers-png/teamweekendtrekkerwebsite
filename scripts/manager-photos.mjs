// A main-branch preview named for the exact JPEG authorizes one immutable upload.
// Manager never forwards its GitHub token to this endpoint.
const repo = 'https://raw.githubusercontent.com/teamweekendtrekkers-png/teamweekendtrekkerwebsite/main/';
const pattern = /^images\/(?:trips|gallery\/[\w-]+|device-covers\/[\w-]+\/[\w-]+)\/(?:[\w-]+_)?r2-([a-f0-9]{64})\.jpg$/;
export default {
  async fetch(request, env) {
    const reply = status => new Response(null,{status});
    const path = new URL(request.url).pathname.slice(1);
    const hash = pattern.exec(path)?.[1];
    if (!hash || request.method !== 'PUT' || /payment|_qr/i.test(path)) return reply(403);
    const length = Number(request.headers.get('content-length'));
    if (!(length > 4 && length <= 8000000)) return reply(413);
    const preview = await fetch(repo+path,{method:'HEAD',redirect:'manual',headers:{'User-Agent':'TWT-Photo-Service'}}).catch(()=>null);
    if (!preview) return reply(503);
    if (preview.status !== 200 || !preview.headers.get('content-type')?.startsWith('image/jpeg')) return reply(403);
    const key = 'manager/'+hash+'.jpg';
    if (await env.PHOTOS.head(key)) return reply(204);
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255) return reply(415);
    const digest = await crypto.subtle.digest('SHA-256',bytes);
    if (Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('') !== hash) return reply(400);
    await env.PHOTOS.put(key,bytes,{sha256:hash,httpMetadata:{
      contentType:'image/jpeg',cacheControl:'public,max-age=31536000,immutable'
    }});
    return reply(201);
  }
};
