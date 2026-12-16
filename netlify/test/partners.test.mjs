/* Live Partners: the Airtable table → the partner logos on the home page (partners.mjs lib +
   function, logos through residency-photo.mjs). Pretend Airtable and Blobs; no network. Run: npm test */
import assert from 'node:assert/strict';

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
function png() { var b = Buffer.alloc(3000, 7); b[0] = 0x89; b.write('PNG', 1); return b; }
function att(id, type) { return { id: id, url: 'https://v5.airtableusercontent.com/x/' + id, filename: id + '.png', type: type || 'image/png', size: 3000, thumbnails: {} }; }
/* field IDs of "Live Partners" */
var F = { name: 'flddmwKwobH5wrcR9', light: 'fldk5cTuldMVLOY9V', dark: 'fldxQiqWTnwa76gxT', link: 'fldEqanlZR8QaD0kH', category: 'fldjKUIAe5dGNSAbO',
  show: 'fldtX7497hhDr9lX8', order: 'fldcB3uIZe39MJRb5', orgApp: 'fldEb3J9IkJKAzaXr', siteApp: 'fld7T5FlnYG6p2zdb' };
function row(n, f) {
  var o = {}; o[F.name] = 'Partner ' + n; o[F.show] = true; o[F.light] = [att('attLOGOLIGHT' + n + 'AAAA')];
  return { id: 'recPRT' + n, createdTime: new Date(Date.UTC(2026, 11, n)).toISOString(), fields: Object.assign(o, f || {}) };
}
var rows = [], down = false;
globalThis.fetch = async function (url) {
  if (url.indexOf('https://api.airtable.com/v0/appluoInSWbZ7x3uS/tblk6ePMdebgbn70I') === 0) {
    if (down) return new Response('{}', { status: 503 });
    return new Response(JSON.stringify({ records: rows }), { status: 200 });
  }
  if (url.indexOf('https://api.airtable.com/') === 0) return new Response('{"records":[]}', { status: 200 });
  if (url.indexOf('https://v5.airtableusercontent.com/') === 0) return new Response(png(), { status: 200 });
  throw new Error('unexpected fetch ' + url);
};
process.env.AIRTABLE_TOKEN = 'pat_FAKE';

var PT = await import('../lib/partners.mjs');
var list = (await import('../functions/partners.mjs')).default, photo = (await import('../functions/residency-photo.mjs')).default;

var ok = 0;
async function t(name, f) { await f(); ok++; console.log('ok  ' + name); }
async function getList() { var r = await list(new Request('http://x/.netlify/functions/partners')); return r.json(); }
async function getPhoto(id) { var r = await photo(new Request('http://x/residency-photo/' + id), { params: { id: id } }); return r.status; }

await t('no partners yet: an empty list, not an error', async function () {
  assert.deepEqual((await getList()).list, []);
});

await t('only ticked rows with a name and a logo; Order first, then the order they were added', async function () {
  rows = [row(1), row(2, { [F.order]: 1 }), row(3, { [F.show]: false }), row(4, { [F.name]: '' }), row(5, { [F.light]: [] }), row(6)];
  await PT.refreshPartners();
  assert.deepEqual((await getList()).list.map(function (p) { return p.name; }), ['Partner 2', 'Partner 1', 'Partner 6']);
});

await t('two logos: light and dark each used; one logo: used for both modes', async function () {
  rows = [row(1, { [F.dark]: [att('attLOGODARK01AAAA')] }), row(2), row(3, { [F.light]: [], [F.dark]: [att('attLOGODARK03AAAA')] })];
  await PT.refreshPartners();
  var b = (await getList()).list;
  assert.equal(b[0].light, '/residency-photo/attLOGOLIGHT1AAAA'); assert.equal(b[0].dark, '/residency-photo/attLOGODARK01AAAA');
  assert.equal(b[1].light, '/residency-photo/attLOGOLIGHT2AAAA'); assert.equal(b[1].dark, '/residency-photo/attLOGOLIGHT2AAAA');
  assert.equal(b[2].light, '/residency-photo/attLOGODARK03AAAA'); assert.equal(b[2].dark, '/residency-photo/attLOGODARK03AAAA');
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
  assert.equal(b.length, 1); assert.equal(b[0].light, '/residency-photo/attLOGODARK01AAAA');
  assert.equal(await getPhoto('attLOGOSVGXX1AAAA'), 404);
  assert.equal(await getPhoto('attLOGODARK01AAAA'), 200);
});

await t('logos: a shown partner\'s is served; an unticked row\'s is not', async function () {
  rows = [row(1), row(2, { [F.show]: false })];
  await PT.refreshPartners();
  assert.equal(await getPhoto('attLOGOLIGHT1AAAA'), 200);
  assert.equal(await getPhoto('attLOGOLIGHT2AAAA'), 404);
});

await t('Airtable down keeps the last list', async function () {
  down = true;
  await assert.rejects(PT.refreshPartners());
  assert.equal((await getList()).list.length, 1);
  down = false;
});

console.log('\n' + ok + ' checks passed');
