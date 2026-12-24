/* Maker Awards nominees (awards.html) and The Festival line-up (festival.html): Airtable → the
   website through lib/showcase.mjs, functions/awards.mjs and lineup.mjs, photos through
   residency-photo.mjs. Pretend Airtable and Blobs; no network. Run: npm test */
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

/* field IDs: "Award nominations" and "Festival line-up" */
var N = { show: 'fldJj4CUzOajXeSPT', name: 'fldWGUHmZ2QqWXom7', category: 'fldbLvHk17W9J5BK4', makers: 'fldSGOV6YuuAus3LU', desc: 'fldE8QhSfXExDzwYn',
  problem: 'flda37Brofe3l0I6c', open: 'fldXUllTHgrUQhy3i', source: 'fldDrwD1WbzQu2Fzc', link: 'fldGKQVtx86YguACa', stage: 'fld0U0p8biUUXDmKk',
  impact: 'fldNyQWzVDvoU1ISy', photos: 'fldbF1pKuMHAqnTIh', at: 'fld9b0pXBKaIM8Rb2', by: 'fldLtRghvAugrndYm', email: 'fld5LFBKMVxzUIjjq', phone: 'fldTW91I6dBijIMHS' };
var L = { name: 'fldZIhNRJP0m9G3cp', n: 'fld14vZS5EcSTD1Dk', status: 'fldPN3zjWDtjsdpLv', type: 'fldrooYZNcTWIftRw', category: 'fldWNbyMjH9pzTMui',
  genre: 'fld1DidqVfk9pDukQ', day: 'fldc8JTVr5ZzmlQiY', time: 'fldSgNAuTXn1xDJX7', order: 'fldr65TbZBbujNdb6', tagline: 'fldGp3E7wvjg9XMAr',
  about: 'fld8sA9u5wbFWrvNZ', photo: 'fldSDfE7Ag0GQXRM0', links: 'fldIYCO5VFFVjoJcH', email: 'fldHtzbvnu1erCxpa', phone: 'fldy1RjmgggUvY3YP', notes: 'fldBhUm0iBh3S3xSB' };
function fields(map, o) { var f = {}; Object.keys(o).forEach(function (k) { f[map[k]] = o[k]; }); return f; }

var noms = [], acts = [], down = false;
globalThis.fetch = async function (url) {
  if (url.indexOf('https://api.airtable.com/v0/appluoInSWbZ7x3uS/') === 0) {
    if (down) return new Response('{}', { status: 503 });
    var table = url.split('/')[5].split('?')[0];
    var records = table === 'tblQGiVOpJ1EexxpN' ? noms : table === 'tblLBGYnwVIkOScf1' ? acts : [];
    return new Response(JSON.stringify({ records: records }), { status: 200 });
  }
  if (url.indexOf('https://v5.airtableusercontent.com/') === 0) return new Response(webp(), { status: 200 });
  throw new Error('unexpected fetch ' + url);
};
process.env.AIRTABLE_TOKEN = 'pat_FAKE';

var S = await import('../lib/showcase.mjs');
var awards = (await import('../functions/awards.mjs')).default, lineup = (await import('../functions/lineup.mjs')).default;
var photo = (await import('../functions/residency-photo.mjs')).default;
var FORMS = (await import('../../site/forms-config.js')).default;

var ok = 0;
async function t(name, f) { await f(); ok++; console.log('ok  ' + name); }
async function get(fn, path) { var r = await fn(new Request('http://x/.netlify/functions/' + path)); assert.equal(r.status, 200); return r.json(); }
async function getPhoto(id) { var r = await photo(new Request('http://x/residency-photo/' + id), { params: { id: id } }); return r.status; }

await t('scrub takes out email addresses and phone numbers, not years or short numbers', async function () {
  assert.equal(S.scrub('Tomas, tomas@example.com'), 'Tomas');
  assert.equal(S.scrub('Call +91 98450 11111 any time'), 'Call any time');
  assert.equal(S.scrub('Started in 2019 with 12 families'), 'Started in 2019 with 12 families');
  assert.equal(S.scrub('Asha (asha.rao@example.org)\nRavi · 9845011111'), 'Asha\nRavi');
});

await t('no nominees and no line-up yet: empty lists, not errors', async function () {
  assert.deepEqual((await get(awards, 'awards')).list, []);
  assert.deepEqual((await get(lineup, 'lineup')).list, []);
});

await t('nominees: only "Show on website" rows, in category order, never the nominator', async function () {
  var cats = FORMS.awards.map(function (a) { return a.name; });
  noms = [
    { id: 'recNOMa1', fields: fields(N, { show: true, name: 'Solar dryer', category: cats[2], makers: 'Tomas D\'Souza, tomas@example.com\n+91 98450 11111', desc: 'Dries fish.',
      open: 'No', source: 'https://github.com/x/dryer', link: 'https://dryer.example.org', stage: 'Prototype', at: '2026-12-02T10:00:00Z',
      by: 'Asha Rao', email: 'asha@example.com', phone: '+91 98450 22222', photos: [att('attNOMINEESHOWN01')] }) },
    { id: 'recNOMb2', fields: fields(N, { show: true, name: 'Repair café', category: cats[0], makers: 'Meera', desc: 'Fixes things.', open: 'Yes',
      source: 'https://github.com/x/cafe', link: 'http://insecure.example.com', at: '2026-12-03T10:00:00Z', by: 'Ravi', email: 'ravi@example.com' }) },
    { id: 'recNOMc3', fields: fields(N, { name: 'Not shown yet', category: cats[0], desc: 'Hidden.', photos: [att('attNOMINEEHIDDEN1')] }) },
    { id: 'recNOMd4', fields: fields(N, { show: true, name: 'Odd category', category: 'Best Hat', desc: 'x', at: '2026-12-01T10:00:00Z' }) }
  ];
  await S.refreshNominees();
  var b = await get(awards, 'awards'), list = b.list;
  assert.deepEqual(list.map(function (x) { return x.name; }), ['Odd category', 'Repair café', 'Solar dryer'], 'unknown category first (no category), then the awards order');
  var dryer = list[2], cafe = list[1];
  assert.equal(list[0].category, '', 'a category that isn\'t one of the awards is dropped');
  assert.equal(dryer.makers, 'Tomas D\'Souza', 'contact details typed into the makers answer are removed');
  assert.equal(dryer.source, '', 'source link only when the project is open (Yes or Partly)');
  assert.equal(cafe.source, 'https://github.com/x/cafe');
  assert.equal(cafe.link, '', 'only https links');
  assert.equal(dryer.id, 'noma1');
  var all = JSON.stringify(b);
  assert.ok(!/Asha|Ravi|@|98450|recNOM/.test(all), 'no nominator, no contact details, no Airtable record ids');
  assert.ok(!/Not shown yet/.test(all));
});

await t('nominee photos: a shown nomination\'s is served; a hidden one\'s is not', async function () {
  assert.equal((await get(awards, 'awards')).list[2].photos[0], '/residency-photo/attNOMINEESHOWN01');
  assert.equal(await getPhoto('attNOMINEESHOWN01'), 200);
  assert.equal(await getPhoto('attNOMINEEHIDDEN1'), 404);
});

await t('line-up: only Live stalls and headliners, in the team\'s order, never the contact details', async function () {
  acts = [
    { id: 'recLU1', fields: fields(L, { n: 1, status: 'Live', type: 'Stall', name: 'Poee Stop', category: 'Food & drink', day: 'Both days', order: 2,
      tagline: 'Goan bread', links: 'poee.example.in\nhttp://insecure.example.com', email: 'stall@example.com', phone: '+91 98450 33333', notes: 'Pays late' }) },
    { id: 'recLU2', fields: fields(L, { n: 2, status: 'Live', type: 'Headliner', name: 'Sample Band', category: 'Food & drink', genre: 'Live electronic', day: 'Sat 23 Jan',
      time: '20:00', order: 1, photo: [att('attLINEUPLIVEACT1')] }) },
    { id: 'recLU3', fields: fields(L, { n: 3, status: 'Draft', type: 'Stall', name: 'Draft stall', photo: [att('attLINEUPDRAFTXXX')] }) },
    { id: 'recLU4', fields: fields(L, { n: 4, status: 'Hidden', type: 'Headliner', name: 'Hidden act' }) },
    { id: 'recLU5', fields: fields(L, { n: 5, status: 'Live', type: 'Stall', name: 'No day yet', day: 'Someday' }) },
    { id: 'recLU6', fields: fields(L, { status: 'Live', type: 'Stall', name: 'No number' }) }
  ];
  await S.refreshLineup();
  var b = await get(lineup, 'lineup'), list = b.list;
  assert.deepEqual(list.map(function (x) { return x.name; }), ['Sample Band', 'Poee Stop', 'No day yet']);
  assert.equal(list[0].type, 'act'); assert.equal(list[0].category, '', 'a headliner has no stall category');
  assert.equal(list[0].time, '20:00'); assert.equal(list[0].photo, '/residency-photo/attLINEUPLIVEACT1');
  assert.equal(list[1].type, 'stall'); assert.equal(list[1].day, 'Both days');
  assert.deepEqual(list[1].links, ['https://poee.example.in/'], 'only https links');
  assert.equal(list[2].day, '', 'a day that isn\'t a festival day is dropped');
  var all = JSON.stringify(b);
  assert.ok(!/@|98450|Pays late|recLU|"order"|"status"/.test(all), 'no contact details, team notes or Airtable internals');
});

await t('line-up: a stall whose first picture is named "logo" is marked, so the page shows it whole', async function () {
  function row(n, type, files) { return { id: 'recLG' + n, fields: fields(L, { n: n, status: 'Live', type: type, name: 'S' + n, photo: files.map(function (f, i) { return Object.assign(att('attLOGOTEST' + n + i + 'XXXX'), { filename: f }); }) }) }; }
  var before = acts;
  acts = [row(1, 'Stall', ['logo-1-mkt-8aa875cc.webp', 'products-1.webp']), row(2, 'Stall', ['Inki logo.png']), row(3, 'Stall', ['products-1.webp', 'logo-1.webp']),
    row(4, 'Stall', ['logotherapy.jpg']), row(5, 'Stall', []), row(6, 'Headliner', ['band logo.png'])];
  await S.refreshLineup();
  assert.deepEqual((await get(lineup, 'lineup')).list.map(function (x) { return x.logo; }), [true, true, false, false, false, false]);
  acts = before; await S.refreshLineup();
});

await t('line-up photos: a Live act\'s is served, a draft\'s is not; Airtable down keeps the last list', async function () {
  assert.equal(await getPhoto('attLINEUPLIVEACT1'), 200);
  assert.equal(await getPhoto('attLINEUPDRAFTXXX'), 404);
  down = true;
  await assert.rejects(S.refreshLineup());
  assert.equal((await get(lineup, 'lineup')).list.length, 3);
  down = false;
});

console.log('\n' + ok + ' checks passed');
