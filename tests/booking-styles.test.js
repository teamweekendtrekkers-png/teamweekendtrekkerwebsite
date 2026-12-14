'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {bundleBookingStyles} = require('../scripts/bundle-homepage-styles.cjs');

test('booking styles preserve cascade and script order across repeated builds', t => {
 const root = fs.mkdtempSync(path.join(os.tmpdir(), 'twt-styles-'));
 t.after(() => fs.rmSync(root, {recursive:true, force:true}));
 const source = path.resolve(__dirname, '..');
 const pages = ['checkout.html', 'trip-detail.html', 'trips.html'];
 fs.cpSync(path.join(source,'css'),path.join(root,'css'),{recursive:true});
 for(const page of pages) fs.copyFileSync(path.join(source,page),path.join(root,page));
 bundleBookingStyles(root);
 for(const page of pages){
  const original = fs.readFileSync(path.join(source,page),'utf8');
  const read = () => fs.readFileSync(path.join(root,page),'utf8');
  const html = read();
  const links = [...html.matchAll(/href="(css\/[^"]+)"/g)];
  assert.ok(links.length > 0 && links.length <= 3, page);
  const order = markup => [...markup.matchAll(/(?:href|src)="([^"]+)"/g)].flatMap(([,url]) =>
    url.startsWith('css/booking-bundle-') ?
      [...fs.readFileSync(path.join(root,url),'utf8').matchAll(/\/\* (css\/[\w.-]+\.css) \*\//g)].map(m => m[1]) :
      [url.split('?')[0]]);
  assert.deepEqual(order(html),order(original));
  bundleBookingStyles(root);
  assert.equal(read(),html);
 }
});