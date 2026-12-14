'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

// Bundle at deployment so the source styles remain editable in their original files.
function bundleHomepageStyles(root) {
 const file = path.join(root, 'index.html');
 let html = fs.readFileSync(file, 'utf8');
 const links = [...html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*href="(css\/[^"]+)"[^>]*>/g)];
 if (!links.length) return null;
 if (links.length === 1 && /^css\/homepage-bundle-[a-f0-9]{12}\.css$/.test(links[0][1])) return links[0][1];
 const output = writeBundle(root, links, 'homepage');
 html = html.replace(links[0][0], '<link rel="stylesheet" href="' + output + '">');
 for (const match of links.slice(1)) html = html.replace(match[0], '');
 fs.writeFileSync(file, html);
 return output;
}

function writeBundle(root, links, prefix) {
 const contents = links.map(match => {
  const relative = match[1].split('?')[0];
  if (!/^css\/[A-Za-z0-9_-]+\.css$/.test(relative)) throw new Error('Invalid stylesheet path');
  const css = fs.readFileSync(path.join(root, relative), 'utf8');
  if (/@import\b/i.test(css)) throw new Error('Resolve CSS imports before bundling: ' + relative);
  return '/* ' + relative + ' */\n' + css.replace(/^\uFEFF/, '').replace(/@charset\s+"[^"]+"\s*;/gi, '');
 }).join('\n');
 const digest = crypto.createHash('sha256').update(contents).digest('hex').slice(0, 12);
 const output = 'css/' + prefix + '-bundle-' + digest + '.css';
 fs.writeFileSync(path.join(root, output), contents);
 return output;
}

// Only combine adjacent local links. External styles, inline overrides and
// scripts retain their exact position in the cascade and execution order.
function bundleBookingStyles(root) {
 const local = /<link rel="stylesheet" href="(css\/[\w.-]+\.css(?:\?[^"]*)?)">/g;
 for (const name of ['trips', 'trip-detail', 'checkout']) {
  const file = path.join(root, name + '.html');
  const html = fs.readFileSync(file, 'utf8');
  let end = 0;
  const groups = [];
  for (const link of html.matchAll(local)) {
   if (!groups.length || html.slice(end, link.index).trim()) groups.push([]);
   groups.at(-1).push(link);
   end = link.index + link[0].length;
  }
  let result = html;
  for (const group of groups.reverse()) {
   if (group.length < 2) continue;
   const href = writeBundle(root, group, 'booking');
   const last = group.at(-1);
   result = result.slice(0, group[0].index) +
     '<link rel="stylesheet" href="' + href + '">' +
     result.slice(last.index + last[0].length);
  }
  if (result !== html) fs.writeFileSync(file, result);
 }
}
module.exports = { bundleHomepageStyles, bundleBookingStyles };
