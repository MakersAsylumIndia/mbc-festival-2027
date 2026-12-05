/* Live residencies: the Airtable table → the website (catalog.mjs, residencies.mjs,
   residency-photo.mjs). Pretend Airtable and Blobs; no network. Run: npm test */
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

/* pretend Airtable: the Live residencies table and the photos' download links */
function webp() { var b = Buffer.alloc(3000, 7); b.write('RIFF', 0); b.write('WEBP', 8); return b; }
function att(id) { return { id: id, url: 'https://v5.airtableusercontent.com/x/' + id, filename: id + '.webp', type: 'image/webp', size: 3000, thumbnails: {} }; }
function row(n, f) {
  return { id: 'recLIVE' + n, fields: Object.assign({ fldChltTYF2rkIUAy: 'Experiment 0' + n, flddc2bKUqAHGfVod: n, fldgnXlT7tFrqQpNo: 'Live', fldrBJYcQOBdwXNFQ: 'Theme ' + n, fldsTU75laCPJ2uZ2: 10 }, f || {}) };
}
var rows = [1, 2, 3, 4, 5].map(function (n) { return row(n); }), down = false, fetched = [];
globalThis.fetch = async function (url) {
  if (url.indexOf('https://api.airtable.com/v0/appluoInSWbZ7x3uS/tbl3tzBzNBXfmwvGW') === 0) {
    if (down) return new Response('{}', { status: 503 });
    return new Response(JSON.stringify({ records: rows }), { status: 200 });
  }
  if (url.indexOf('https://api.airtable.com/v0/appluoInSWbZ7x3uS/tblpbw7fcmfxcXZCU') === 0) return new Response('{"records":[]}', { status: 200 });   /* Live speakers: none */
  if (url.indexOf('https://v5.airtableusercontent.com/') === 0) { fetched.push(url); return new Response(webp(), { status: 200 }); }
  throw new Error('unexpected fetch ' + url);
};
process.env.AIRTABLE_TOKEN = 'pat_FAKE';

var CORE = await import('../lib/core.mjs'), STORE = await import('../lib/store.mjs'), CAT = await import('../lib/catalog.mjs');
var list = (await import('../functions/residencies.mjs')).default, photo = (await import('../functions/residency-photo.mjs')).default;
var R = await import('../lib/residency.mjs');

var ok = 0;
async function t(name, f) { await f(); ok++; console.log('ok  ' + name); }
async function getList() { STORE.forgetResidencies(); var r = await list(new Request('http://x/.netlify/functions/residencies')); return r.json(); }
async function getPhoto(id) { var r = await photo(new Request('http://x/residency-photo/' + id), { params: { id: id } }); return { status: r.status, type: r.headers.get('content-type'), size: (await r.arrayBuffer()).byteLength }; }
var buyer = { name: 'Meera Iyer', email: 'meera@example.com', phone: '+91 9820011223', pincode: '403507', city: 'North Goa', district: 'North Goa', state: 'Goa', country: 'India' };
function resident(exp) { return { buyer: buyer, residents: [{ name: 'Asha Rao', dob: '1990-01-01', email: 'asha@example.com', phone: '+91 9811111111', experiment: exp }] }; }

await t('the website copies Live residencies from Airtable; the residency numbers are the No. column', async function () {
  var b = await getList();
  assert.equal(b.list.length, 5);
  assert.deepEqual(b.list.map(function (e) { return e.n; }), [1, 2, 3, 4, 5]);
  assert.equal(CORE.TICKETS.experiments[3].rec, 'recLIVE4');
  assert.equal(CORE.expName(CORE.TICKETS.experiments[3]), 'Experiment 04 · Theme 4');
});

await t('a new Live row shows up and can be booked; Draft and Hidden rows are off the website and not bookable', async function () {
  rows.push(row(6, { fldChltTYF2rkIUAy: 'Soft circuits on handloom', fldrBJYcQOBdwXNFQ: '', fldsTU75laCPJ2uZ2: 8, fldlIKUgarYGGhHUZ: 'Weaving with conductive thread.',
    fldYkPobxgFHZLqAH: 'Anita Kulkarni — Textile engineer', flda7NwJW1nrRQXAx: 'Scissors\nOld fabric', fldMVJr2Su99SRewo: 'Weaver\'s shed', fldSiaj2BpCAQZIE8: '~2 km' }));
  rows.push(row(7, { fldgnXlT7tFrqQpNo: 'Draft', fldChltTYF2rkIUAy: 'Not ready yet' }));
  rows[1].fields.fldgnXlT7tFrqQpNo = 'Hidden';
  await CAT.refreshResidencies();
  var b = await getList();
  assert.deepEqual(b.list.map(function (e) { return e.n; }), [1, 3, 4, 5, 6]);
  var six = b.list[4];
  assert.equal(six.name, 'Soft circuits on handloom'); assert.equal(six.cap, 8); assert.equal(six.taken, 0);
  assert.deepEqual(six.leads, [{ name: 'Anita Kulkarni', role: 'Textile engineer' }]); assert.deepEqual(six.bring, ['Scissors', 'Old fabric']);
  assert.ok(!('rec' in six) && !('status' in six), 'no Airtable internals on the public list');
  assert.ok(b.all.some(function (e) { return e.n === 2 && e.live === false; }), 'the team scanner still knows the hidden one');
  assert.ok(!b.all.some(function (e) { return e.n === 7; }), 'drafts stay private');
  assert.equal(CORE.price(resident(6), await STORE.sold()).errors, undefined);
  assert.match(CORE.price(resident(2), await STORE.sold()).errors[0], /isn't open any more/);
  assert.match(CORE.price(resident(7), await STORE.sold()).errors[0], /isn't open any more/);
});

await t('picking on My pass: a hidden residency is refused; its name is still known for people already in it', async function () {
  await STORE.setJSON('pass/P-TEST0001', { id: 'P-TEST0001', kind: 'resident', name: 'Asha', orderId: 'order_X', experiment: '' });
  var r = await R.setResidency('P-TEST0001', 2, 'resident', 'asha@example.com');
  assert.equal(r.ok, false); assert.match(r.message, /isn't open/);
  assert.equal(R.expLabel(2), 'Experiment 02 · Theme 2');
  assert.deepEqual((await R.studios()).map(function (s) { return s.n; }), [1, 3, 4, 5, 6]);
});

await t('photos: served from our own copy for live residencies (and their application); drafts\' photos are not', async function () {
  rows[5].fields.fldQVu2RWcwZnmCGN = [att('attPHOTOLIVE0001A')];
  rows[5].fields.fldUXJEpLPcxfiDHC = [att('attHOSTFROMAPP01A')];   /* host photo from the linked application */
  rows[6].fields.fldQVu2RWcwZnmCGN = [att('attPHOTODRAFT001A')];
  await CAT.refreshResidencies();
  var six = (await getList()).list[4];
  assert.equal(six.image, '/residency-photo/attPHOTOLIVE0001A');
  assert.equal(six.leads[0].photo, '/residency-photo/attHOSTFROMAPP01A');
  var p = await getPhoto('attPHOTOLIVE0001A');
  assert.equal(p.status, 200); assert.equal(p.type, 'image/webp');
  assert.equal((await getPhoto('attPHOTOLIVE0001A')).status, 200);
  assert.equal(fetched.length, 1, 'copied from Airtable once, then served from Blobs');
  assert.equal((await getPhoto('attPHOTODRAFT001A')).status, 404);
  assert.equal((await getPhoto('attNOTINTHELIST1A')).status, 404);
  assert.equal((await getPhoto('../../etc/passwd')).status, 404);
});

await t('the Studio Experiments page gets everything from the host form: outcome, host bio + links, the studio (never its address)', async function () {
  Object.assign(rows[5].fields, {
    fldTxHFOxhEn7Zlfl: ['A woven panel that lights up when touched.'],            /* outcome, from the application */
    fldX6w2rV04il3qla: ['Textile engineer.\n\nRuns a handloom studio.'],          /* host bio, from the application */
    fldLPD5UdFS0F3nnk: 'anita.example.in\nhttp://insecure.example.com\njavascript:alert(1)\nhttps://instagram.com/anita',
    fldyY06e33Xr8H5Sg: ['Weaver\'s shed'], fldFiojP101w5Vlqn: ['A shed with six looms.'], fld5XJKynmdrYurCU: [['Wi-Fi', 'Power backup'], ['Wi-Fi']],
    fld9G3i3cDUIQOC7X: [att('attSTUDIOLIVE001A')]
  });
  rows[6].fields.fld9G3i3cDUIQOC7X = [att('attSTUDIODRAFT01A')];
  await CAT.refreshResidencies();
  var six = (await getList()).list[4];
  assert.equal(six.outcome, 'A woven panel that lights up when touched.');
  assert.equal(six.bio, 'Textile engineer.\n\nRuns a handloom studio.');
  assert.deepEqual(six.links, ['https://anita.example.in/', 'https://instagram.com/anita'], 'only https links reach the page');
  assert.deepEqual(six.studio, { name: 'Weaver\'s shed', desc: 'A shed with six looms.', facilities: ['Wi-Fi', 'Power backup'], photos: ['/residency-photo/attSTUDIOLIVE001A'] });
  assert.ok(!/address|lat|lng|phone|email|contact/i.test(JSON.stringify(six.studio)), 'no address or contact');
  assert.equal((await getPhoto('attSTUDIOLIVE001A')).status, 200);
  assert.equal((await getPhoto('attSTUDIODRAFT01A')).status, 404, 'a draft\'s studio photos stay private');
  /* the row's own text wins over the application's */
  rows[5].fields.fldn1MpdbgeATi6oK = 'Edited by the team.';
  await CAT.refreshResidencies();
  assert.equal((await getList()).list[4].outcome, 'Edited by the team.');
});

await t('Airtable down, an empty table or a deleted row: the website keeps working with what it had', async function () {
  down = true;
  await assert.rejects(CAT.refreshResidencies());
  down = false;
  var saved = rows; rows = [];
  await assert.rejects(CAT.refreshResidencies(), /empty/);
  rows = saved.filter(function (r) { return r.id !== 'recLIVE3'; });   /* someone deleted row No. 3 */
  await CAT.refreshResidencies();
  var b = await getList();
  assert.ok(!b.list.some(function (e) { return e.n === 3; }));
  assert.equal(R.expLabel(3), 'Experiment 03 · Theme 3', 'people booked into it keep its name');
  assert.equal(R.expLabel(6), 'Soft circuits on handloom');
});

console.log('\n' + ok + ' checks passed');
