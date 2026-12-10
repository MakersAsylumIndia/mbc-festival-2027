/* People of the Festival: the Airtable table → the home page (people.mjs lib + function, photos
   through residency-photo.mjs). Pretend Airtable and Blobs; no network. Run: npm test */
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
function webp() { var b = Buffer.alloc(3000, 7); b.write('RIFF', 0); b.write('WEBP', 8); return b; }
function att(id) { return { id: id, url: 'https://v5.airtableusercontent.com/x/' + id, filename: id + '.webp', type: 'image/webp', size: 3000, thumbnails: {} }; }
/* field IDs of "People of the Festival" */
var F = { name: 'fldFDzAoCoP1ZzXS3', photo: 'fldstDbo8kYKLNIgK', title: 'fld2nfSKwV1Br32qM', link: 'fld6qHTZnw3DYVISP', role: 'flduRqeJ1SWiXTYJr', show: 'flds3ABXLWSjFvPyx', order: 'fldJ2d0580mjB78Uk' };
function row(n, f) { var o = {}; o[F.name] = 'Person ' + n; o[F.show] = true; return { id: 'recPPL' + n, createdTime: new Date(Date.UTC(2026, 11, n)).toISOString(), fields: Object.assign(o, f || {}) }; }
var rows = [], down = false;
globalThis.fetch = async function (url) {
  if (url.indexOf('https://api.airtable.com/v0/appluoInSWbZ7x3uS/tblrh5hp1eIunViVL') === 0) {
    if (down) return new Response('{}', { status: 503 });
    return new Response(JSON.stringify({ records: rows }), { status: 200 });
  }
  if (url.indexOf('https://api.airtable.com/') === 0) return new Response('{"records":[]}', { status: 200 });
  if (url.indexOf('https://v5.airtableusercontent.com/') === 0) return new Response(webp(), { status: 200 });
  throw new Error('unexpected fetch ' + url);
};
process.env.AIRTABLE_TOKEN = 'pat_FAKE';

var PP = await import('../lib/people.mjs');
var list = (await import('../functions/people.mjs')).default, photo = (await import('../functions/residency-photo.mjs')).default;

var ok = 0;
async function t(name, f) { await f(); ok++; console.log('ok  ' + name); }
async function getList() { var r = await list(new Request('http://x/.netlify/functions/people')); return r.json(); }
async function getPhoto(id) { var r = await photo(new Request('http://x/residency-photo/' + id), { params: { id: id } }); return r.status; }

await t('no people yet: an empty list, not an error', async function () {
  assert.deepEqual((await getList()).list, []);
});

await t('only ticked rows with a name; Order first, then the order they were added', async function () {
  rows = [row(1), row(2, { [F.order]: 1 }), row(3, { [F.show]: false }), row(4, { [F.name]: '' }), row(5)];
  await PP.refreshPeople();
  assert.deepEqual((await getList()).list.map(function (p) { return p.name; }), ['Person 2', 'Person 1', 'Person 5']);
});

await t('a card has name, title, role, link and photo only: https links, no contact details', async function () {
  rows = [row(1, { [F.title]: 'Founder, Sample Studio', [F.role]: 'Speaker', [F.link]: 'sample.example.in', [F.photo]: [att('attPERSONSHOWN01A')] }),
    row(2, { [F.link]: 'http://insecure.example.com' }), row(3, { [F.link]: 'javascript:alert(1)' })];
  await PP.refreshPeople();
  var b = (await getList()).list;
  assert.deepEqual(b[0], { name: 'Person 1', title: 'Founder, Sample Studio', role: 'Speaker', link: 'https://sample.example.in/', photo: '/residency-photo/attPERSONSHOWN01A' });
  assert.equal(b[1].link, ''); assert.equal(b[2].link, '');
  assert.deepEqual(Object.keys(b[1]).sort(), ['link', 'name', 'photo', 'role', 'title']);
});

await t('photos: a shown person\'s is served; an unticked row\'s is not', async function () {
  rows = [row(1, { [F.photo]: [att('attPERSONSHOWN01A')] }), row(2, { [F.show]: false, [F.photo]: [att('attPERSONHIDDEN1A')] })];
  await PP.refreshPeople();
  assert.equal(await getPhoto('attPERSONSHOWN01A'), 200);
  assert.equal(await getPhoto('attPERSONHIDDEN1A'), 404);
});

await t('Airtable down keeps the last list', async function () {
  down = true;
  await assert.rejects(PP.refreshPeople());
  assert.equal((await getList()).list.length, 1);
  down = false;
});

console.log('\n' + ok + ' checks passed');
