const issuer = 'https://token.actions.githubusercontent.com';
const audience = 'twt-photo-publisher';
const decode = value => Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')), c => c.charCodeAt(0));
const parse = value => JSON.parse(new TextDecoder().decode(decode(value)));
let keys, until = 0;

export async function authorized(header) {
  if (!header?.startsWith('Bearer ')) return false;
  const parts = header.slice(7).split('.');
  if (parts.length !== 3) return false;
  const [head, body, signature] = parts;
  const {kid, alg} = parse(head);
  const c = parse(body);
  const now = Date.now()/1000;
  if (alg !== 'RS256' || c.iss !== issuer || c.aud !== audience ||
      !(c.exp > now && c.nbf <= now + 10) || c.repository_id !== '1122662463' ||
      c.ref !== 'refs/heads/main' || c.event_name !== 'push' ||
      c.environment !== 'github-pages' ||
      c.workflow_ref !== 'teamweekendtrekkers-png/teamweekendtrekkerwebsite/.github/workflows/validate.yml@refs/heads/main') return false;
  if (now >= until) {
    const r = await fetch(issuer + '/.well-known/jwks');
    if (!r.ok) return false;
    keys = (await r.json()).keys;
    until = now + 300;
  }
  const jwk = keys.find(k => k.kid === kid);
  if (!jwk) return false;
  const key = await crypto.subtle.importKey('jwk', jwk, {name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
  return crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,decode(signature),new TextEncoder().encode(head+'.'+body));
}

export default {
  async fetch(request, env) {
    const reply = status => new Response(null,{status});
    if (!await authorized(request.headers.get('Authorization')).catch(()=>false)) return reply(401);
    const key = new URL(request.url).pathname.slice(1);
    const match = /^photos\/([a-f0-9]{64})\.webp$/.exec(key);
    if (!match) return reply(400);
    if (request.method === 'HEAD') return reply(await env.PHOTOS.head(key) ? 200 : 404);
    if (request.method !== 'PUT') return reply(405);
    const size = Number(request.headers.get('Content-Length'));
    if (!(size >= 12 && size <= 12000000)) return reply(413);
    const data = await request.arrayBuffer();
    if (!/^RIFF[\s\S]{4}WEBP/.test(new TextDecoder('latin1').decode(data.slice(0,12)))) return reply(415);
    await env.PHOTOS.put(key,data,{sha256:match[1],httpMetadata:{
      contentType:'image/webp',cacheControl:'public,max-age=31536000,immutable'
    }});
    return reply(201);
  }
};
