/* Live Partners: the Airtable table → the partner logos on the home page (partners.mjs lib +
   function, balanced logos through partner-logo.mjs, originals through residency-photo.mjs).
   Pretend Airtable and Blobs; no network. Run: npm test */
import assert from 'node:assert/strict';
import pngjs from 'pngjs';
import jpeg from 'jpeg-js';

var mem = new Map();
globalThis.__MBC_LOCK_WAIT = 1;
globalThis.__MBC_RATE = false;
globalThis.__MBC_STORE = {
  get: async function (k, o) { if (!mem.has(k)) return null; var v = mem.get(k); return o && o.type === 'arrayBuffer' ? v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength) : JSON.parse(v); },
  set: async function (k, v) { mem.set(k, Buffer.from(v)); },
  setJSON: async function (k, v) { mem.set(k, JSON.stringify(v)); },
  delete: async function (k) { mem.delete(k); },
  list: async function (o) { return { blobs: [...mem.keys()].filter(function (k) { return k.indexOf(o.prefix) === 0; }).map(function (k) { return { key: k }; }) }; }
};
/* real image files: a W x H picture, see-through (or white, for a JPEG), with a solid c-coloured
   block from (x0,y0) to (x1,y1) */
function picture(W, H, x0, y0, x1, y1, c, asJpeg) {
  var d = Buffer.alloc(W * H * 4);
  for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
    var i = (y * W + x) * 4, on = x >= x0 && x < x1 && y >= y0 && y < y1;
    if (asJpeg) { d[i] = d[i + 1] = d[i + 2] = on ? c : 255; d[i + 3] = 255; }
    else if (on) { d[i] = d[i + 1] = d[i + 2] = c; d[i + 3] = 255; }
  }
  if (asJpeg) return Buffer.from(jpeg.encode({ width: W, height: H, data: d }, 95).data);
  var p = new pngjs.PNG({ width: W, height: H }); p.data = d; return pngjs.PNG.sync.write(p);
}
function readPng(b) { return pngjs.PNG.sync.read(Buffer.from(b)); }
/* the box around the non-see-through part of a PNG */
function inkBox(p) {
  var x0 = p.width, y0 = p.height, x1 = -1, y1 = -1;
  for (var y = 0; y < p.height; y++) for (var x = 0; x < p.width; x++) if (p.data[(y * p.width + x) * 4 + 3] > 128) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return { w: x1 - x0 + 1, h: y1 - y0 + 1, x0: x0, y0: y0 };
}
var files = {};   /* logo id → the file Airtable sends; anything else gets a wide dark bar */
function png() { return picture(400, 120, 20, 20, 380, 100, 0); }
function att(id, type) { return { id: id, url: 'https://v5.airtableusercontent.com/x/' + id, filename: id + '.png', type: type || 'image/png', size: 3000, thumbnails: {} }; }
/* field IDs of "Live Partners" */
var F = { name: 'flddmwKwobH5wrcR9', light: 'fldk5cTuldMVLOY9V', dark: 'fldxQiqWTnwa76gxT', link: 'fldEqanlZR8QaD0kH', category: 'fldjKUIAe5dGNSAbO',
  show: 'fldtX7497hhDr9lX8', orgApp: 'fldEb3J9IkJKAzaXr', siteApp: 'fld7T5FlnYG6p2zdb' };
function row(n, f) {
  var o = {}; o[F.name] = 'Partner ' + n; o[F.show] = true; o[F.light] = [att('attLOGOLIGHT' + n + 'AAAA')];
  return { id: 'recPRT' + n, createdTime: new Date(Date.UTC(2026, 11, n)).toISOString(), fields: Object.assign(o, f || {}) };
}
var rows = [], down = false, lastUrl = '';
globalThis.fetch = async function (url) {
  if (url.indexOf('https://api.airtable.com/v0/appluoInSWbZ7x3uS/tblk6ePMdebgbn70I') === 0) {
    lastUrl = url;
    if (down) return new Response('{}', { status: 503 });
    return new Response(JSON.stringify({ records: rows }), { status: 200 });
  }
  if (url.indexOf('https://api.airtable.com/') === 0) return new Response('{"records":[]}', { status: 200 });
  if (url.indexOf('https://v5.airtableusercontent.com/') === 0) { var id = url.split('/').pop(); return new Response(files[id] || png(), { status: 200 }); }
  throw new Error('unexpected fetch ' + url);
};
process.env.AIRTABLE_TOKEN = 'pat_FAKE';

var PT = await import('../lib/partners.mjs');
var list = (await import('../functions/partners.mjs')).default, photo = (await import('../functions/residency-photo.mjs')).default;
var logoFn = (await import('../functions/partner-logo.mjs')).default, V = (await import('../lib/logo-balance.mjs')).VERSION;

var ok = 0;
async function t(name, f) { await f(); ok++; console.log('ok  ' + name); }
async function getList() { var r = await list(new Request('http://x/.netlify/functions/partners')); return r.json(); }
async function getPhoto(id) { var r = await photo(new Request('http://x/residency-photo/' + id), { params: { id: id } }); return r.status; }
async function getLogo(u) { var id = u.split('/').pop(); return logoFn(new Request('http://x' + u), { params: { id: id } }); }
function L(l, d, w) { return '/partner-logo/' + V + '.' + l + '.' + (d || l) + '.' + (w || 'l'); }

await t('no partners yet: an empty list, not an error', async function () {
  assert.deepEqual((await getList()).list, []);
});

await t('only ticked rows with a name and a logo, in the order of the rows in Grid view (not when they were added)', async function () {
  rows = [row(6), row(1), row(3, { [F.show]: false }), row(4, { [F.name]: '' }), row(5, { [F.light]: [] }), row(2)];
  await PT.refreshPartners();
  assert.ok(/[?&]view=viwbgZ88znl9itJ9N(&|$)/.test(lastUrl), 'asks Airtable for Grid view\'s order');
  assert.deepEqual((await getList()).list.map(function (p) { return p.name; }), ['Partner 6', 'Partner 1', 'Partner 2']);
});

await t('two logos: light and dark each used; one logo: used for both modes', async function () {
  rows = [row(1, { [F.dark]: [att('attLOGODARK01AAAA')] }), row(2), row(3, { [F.light]: [], [F.dark]: [att('attLOGODARK03AAAA')] })];
  await PT.refreshPartners();
  var b = (await getList()).list;
  assert.equal(b[0].light, L('attLOGOLIGHT1AAAA', 'attLOGODARK01AAAA')); assert.equal(b[0].dark, L('attLOGOLIGHT1AAAA', 'attLOGODARK01AAAA', 'd'));
  assert.equal(b[1].light, L('attLOGOLIGHT2AAAA')); assert.equal(b[1].dark, L('attLOGOLIGHT2AAAA'));
  assert.equal(b[2].light, L('attLOGODARK03AAAA')); assert.equal(b[2].dark, L('attLOGODARK03AAAA'));
});

await t('a linked Partner enquiry fills in an empty Name and Link; the row\'s own values win', async function () {
  rows = [row(1, { [F.name]: '', [F.orgApp]: ['Enquiry Org'], [F.siteApp]: ['enquiry.example.org'] }),
    row(2, { [F.link]: 'https://own.example.com/', [F.orgApp]: ['Other Name'], [F.siteApp]: ['https://other.example.com/'] })];
  await PT.refreshPartners();
  var b = (await getList()).list;
  assert.equal(b[0].name, 'Enquiry Org'); assert.equal(b[0].link, 'https://enquiry.example.org/');
  assert.equal(b[1].name, 'Partner 2'); assert.equal(b[1].link, 'https://own.example.com/');
});

await t('a logo has name, link, category and the two logos only; https links only', async function () {
  rows = [row(1, { [F.link]: 'http://insecure.example.com', [F.category]: { name: 'Media Partners' } }), row(2, { [F.link]: 'javascript:alert(1)' })];
  await PT.refreshPartners();
  var b = (await getList()).list;
  assert.equal(b[0].link, ''); assert.equal(b[1].link, ''); assert.equal(b[0].category, 'Media Partners');
  assert.deepEqual(Object.keys(b[0]).sort(), ['category', 'dark', 'light', 'link', 'name']);
});

await t('SVG logos are skipped (the other logo, if any, is used)', async function () {
  rows = [row(1, { [F.light]: [att('attLOGOSVGXX1AAAA', 'image/svg+xml')], [F.dark]: [att('attLOGODARK01AAAA')] }), row(2, { [F.light]: [att('attLOGOSVGXX2AAAA', 'image/svg+xml')] })];
  await PT.refreshPartners();
  var b = (await getList()).list;
  assert.equal(b.length, 1); assert.equal(b[0].light, L('attLOGODARK01AAAA'));
  assert.equal(await getPhoto('attLOGOSVGXX1AAAA'), 404);
  assert.equal(await getPhoto('attLOGODARK01AAAA'), 200);
});

await t('logos: a shown partner\'s is served; an unticked row\'s is not', async function () {
  rows = [row(1), row(2, { [F.show]: false })];
  await PT.refreshPartners();
  assert.equal(await getPhoto('attLOGOLIGHT1AAAA'), 200);
  assert.equal(await getPhoto('attLOGOLIGHT2AAAA'), 404);
});

await t('balanced: a long logo comes out shorter than a square one, both on canvases of the same height', async function () {
  files.attLONGXXXXXXAAAA = picture(1200, 300, 100, 100, 1100, 200, 0);   /* a 10:1 bar with lots of margin */
  files.attSQUAREXXXXAAAA = picture(300, 300, 0, 0, 300, 300, 0);           /* a solid square, no margin */
  rows = [row(1, { [F.light]: [att('attLONGXXXXXXAAAA')] }), row(2, { [F.light]: [att('attSQUAREXXXXAAAA')] })];
  await PT.refreshPartners();
  var b = (await getList()).list, r1 = await getLogo(b[0].light), r2 = await getLogo(b[1].light);
  assert.equal(r1.status, 200); assert.equal(r1.headers.get('content-type'), 'image/png');
  var p1 = readPng(await r1.arrayBuffer()), p2 = readPng(await r2.arrayBuffer()), k1 = inkBox(p1), k2 = inkBox(p2);
  assert.equal(p1.height, 240); assert.equal(p2.height, 240);
  assert.ok(k1.h < k2.h / 2, 'the long bar is drawn much shorter: ' + k1.h + ' vs ' + k2.h);
  assert.ok(Math.abs(k1.w / k1.h - 10) < 0.5, 'its shape is kept');
  /* centred, and never so close to square that the page would draw it taller */
  assert.ok(Math.abs(k2.x0 - (p2.width - k2.w - k2.x0)) <= 1 && Math.abs(k2.y0 - (240 - k2.h - k2.y0)) <= 1);
  assert.ok(p1.width >= 1.4 * p1.height && p2.width >= 1.4 * p2.height);
});

await t('balanced: light and dark versions get the same size and place; JPEG logos work too', async function () {
  files.attPAIRLIGHTXAAAA = picture(500, 200, 50, 50, 450, 150, 0);
  files.attPAIRDARKXXAAAA = picture(1000, 400, 100, 100, 900, 300, 255);  /* same logo, twice the size, white */
  files.attJPEGXXXXXXAAAA = picture(400, 200, 40, 40, 360, 160, 0, true);
  rows = [row(1, { [F.light]: [att('attPAIRLIGHTXAAAA')], [F.dark]: [att('attPAIRDARKXXAAAA')] }), row(2, { [F.light]: [att('attJPEGXXXXXXAAAA', 'image/jpeg')] })];
  await PT.refreshPartners();
  var b = (await getList()).list;
  var a = readPng(await (await getLogo(b[0].light)).arrayBuffer()), d = readPng(await (await getLogo(b[0].dark)).arrayBuffer());
  assert.deepEqual([a.width, a.height], [d.width, d.height]);
  var ka = inkBox(a), kd = inkBox(d);
  assert.ok(Math.abs(ka.w - kd.w) <= 1 && Math.abs(ka.h - kd.h) <= 1 && Math.abs(ka.x0 - kd.x0) <= 1);
  assert.equal(d.data[((ka.y0 + 5) * d.width + ka.x0 + 5) * 4], 255, 'the dark one stays white');
  var j = await getLogo(b[1].light);
  assert.equal(j.status, 200); assert.equal(readPng(await j.arrayBuffer()).height, 240);
});

await t('balanced: done once and kept; balancing an already balanced logo changes nothing', async function () {
  files.attONCEXXXXXXAAAA = picture(800, 200, 0, 0, 800, 200, 0);
  rows = [row(1, { [F.light]: [att('attONCEXXXXXXAAAA')] })];
  await PT.refreshPartners();
  var u = (await getList()).list[0].light, first = Buffer.from(await (await getLogo(u)).arrayBuffer());
  assert.ok(mem.has('logo/' + u.split('/').pop()));
  files.attONCEXXXXXXAAAA = Buffer.from('changed');   /* not fetched again */
  assert.ok(first.equals(Buffer.from(await (await getLogo(u)).arrayBuffer())));
  files.attAGAINXXXXXAAAA = first;
  rows = [row(1, { [F.light]: [att('attAGAINXXXXXAAAA')] })];
  await PT.refreshPartners();
  var again = readPng(await (await getLogo((await getList()).list[0].light)).arrayBuffer()), k0 = inkBox(readPng(first)), k1 = inkBox(again);
  assert.ok(Math.abs(k0.w - k1.w) <= 2 && Math.abs(k0.h - k1.h) <= 2, k0.w + 'x' + k0.h + ' vs ' + k1.w + 'x' + k1.h);
});

await t('a logo that can\'t be balanced (WebP) is sent on to the original; unknown or old addresses are refused', async function () {
  files.attWEBPXXXXXXAAAA = Buffer.concat([Buffer.from('RIFF\0\0\0\0WEBPVP8 '), Buffer.alloc(100, 1)]);
  rows = [row(1, { [F.light]: [att('attWEBPXXXXXXAAAA', 'image/webp')] })];
  await PT.refreshPartners();
  var u = (await getList()).list[0].light, r = await getLogo(u);
  assert.equal(r.status, 302); assert.equal(r.headers.get('location'), '/residency-photo/attWEBPXXXXXXAAAA');
  assert.equal((await getLogo(L('attNOTSHOWNXXAAAA'))).status, 404);
  assert.equal((await getLogo('/partner-logo/b0.attWEBPXXXXXXAAAA.attWEBPXXXXXXAAAA.l')).status, 404);
  assert.equal((await getLogo('/partner-logo/../../etc')).status, 404);
});

await t('Airtable down keeps the last list', async function () {
  down = true;
  await assert.rejects(PT.refreshPartners());
  assert.equal((await getList()).list.length, 1);
  down = false;
});

console.log('\n' + ok + ' checks passed');
