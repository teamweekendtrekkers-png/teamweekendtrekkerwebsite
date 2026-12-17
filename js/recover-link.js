// Only navigate to a trip known to this deployment.
function matchTripLink(path, links) {
  let decoded;
  try { decoded = decodeURIComponent(path); } catch { return null; }
  const clean = decoded.replace(/[\u200b-\u200f\u2060\ufeff]/g,'').trim()
    .replace(/[.,;:!…)\]}>'"]+$/u,'').trim().replace(/\/+/g,'/');
  const match = /^\/trips\/([^/]+)(?:\/index\.html)?\/?$/i.exec(clean);
  if (!match) return null;
  const key = match[1].trim().toLowerCase().replace(/\.html$/,'')
    .replace(/[\s\u2010-\u2015]+/g,'-');
  if (!Object.hasOwn(links,key)) return null;
  const [slug,id] = links[key];
  if (!/^[a-z0-9][a-z0-9_-]*$/.test(slug)) return null;
  const target = '/trips/'+slug+'/';
  return path === target ? null : {target,id};
}

if (typeof module !== 'undefined' && module.exports) module.exports = matchTripLink;
else {
  const hit = matchTripLink(location.pathname, JSON.parse(document.getElementById('trip-links').textContent));
  if (hit) {
    document.getElementById('status').textContent = 'TRIP FOUND';
    document.getElementById('heading').textContent = 'Opening your trip…';
    document.getElementById('message').textContent = 'If the page does not open, use the link below.';
    const action = document.getElementById('action');
    action.href = hit.target + location.search + location.hash;
    action.textContent = 'View trip';
    // Navigation also works if analytics is blocked or offline.
    const go = () => location.replace(action.href);
    const fallback = setTimeout(go, 650);
    window.addEventListener('DOMContentLoaded', async () => {
      try {
        window.TwtJourney?.track('link_recovered',hit.id);
        await window.TwtJourney?.flush();
      } finally {
        clearTimeout(fallback);
        go();
      }
    });
  } else {
    window.addEventListener('DOMContentLoaded', () => window.TwtJourney?.track('link_unmatched'));
  }
}
