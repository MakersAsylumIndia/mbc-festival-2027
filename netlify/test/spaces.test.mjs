/* Studio offers (host.html → offer-space, apply-photo with kind=space).
   Pretend Airtable (rows and attachment uploads) and email. No network. Run: npm test */
import assert from 'node:assert/strict';

var mem = new Map();
globalThis.__MBC_LOCK_WAIT = 1;
globalThis.__MBC_RATE = false;
globalThis.__MBC_STORE = {
  get: async function (k) { return mem.has(k) ? JSON.parse(mem.get(k)) : null; },
  setJSON: async function (k, v) { mem.set(k, JSON.stringify(v)); },
  delete: async function (k) { mem.delete(k); },
  list: async function (o) { return { blobs: [...mem.keys()].filter(function (k) { return k.indexOf(o.prefix) === 0; }).map(function (k) { return { key: k }; }) }; }
};
var rows = [], uploads = [], airtableDown = false, mails = [];
globalThis.__MBC_MAIL = async function (m) { mails.push(m); };
globalThis.fetch = async function (url, opt) {
  if (airtableDown) return new Response('{"error":{"type":"SERVER_ERROR"}}', { status: 503 });
  if (url.indexOf('https://content.airtable.com/') === 0) {
    var p = url.split('/'), b = JSON.parse(opt.body);
    uploads.push({ record: p[5], field: p[6], type: b.contentType, name: b.filename });
    return new Response('{"id":"' + p[5] + '"}', { status: 200 });
  }
  if (url.indexOf('https://api.airtable.com/') === 0) {
    var body = JSON.parse(opt.body);
    return new Response(JSON.stringify({ records: body.records.map(function (r) { var x = { id: 'recSPC' + rows.length, table: url.split('/')[5], fields: r.fields }; rows.push(x); return x; }) }), { status: 200 });
  }
  throw new Error('unexpected fetch ' + url);
};
process.env.AIRTABLE_TOKEN = 'pat_FAKE';
process.env.MBC_SECRET = 'test-secret-that-is-long-enough-0123456789';

var S = await import('../functions/offer-space.mjs'), offer = S.default, photo = (await import('../functions/apply-photo.mjs')).default;
var A = await import('../functions/apply-residency.mjs');

var ok = 0;
async function t(name, f) { await f(); ok++; console.log('ok  ' + name); }
async function call(body) { var r = await offer(new Request('http://x/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })); return { status: r.status, body: await r.json() }; }
async function send(up, id, kind, bytes) {
  var q = '?id=' + id + '&exp=' + up.exp + '&sig=' + up.sig + '&kind=' + kind;
  var r = await photo(new Request('http://x/.netlify/functions/apply-photo' + q, { method: 'POST', headers: { 'Content-Type': 'image/webp' }, body: bytes }));
  return { status: r.status, body: await r.json() };
}
function webp(n) { var b = Buffer.alloc(n || 5000, 7); b.write('RIFF', 0); b.write('WEBP', 8); return b; }
function good(over) {
  return Object.assign({ name: 'The Mango Shed', desc: 'A 900 sq ft open shed under mango trees with a cement floor, six long tables and good daylight.',
    capacity: '20', lat: 15.61234567, lng: 73.84987654, mapLink: '', address: 'Behind the chapel, Moira, Bardez',
    facilities: ['Wi-Fi', 'Toilets', 'Not a real one', 'Wi-Fi'], equipment: 'Two workbenches, a drill press, extension boards.',
    contact: 'Rui Fernandes', role: 'Owner', email: 'Rui@Example.com', phone: '+91 98220 12345', photos: 3, consent: true, website: '' }, over || {});
}
var F = { name: 'fld47hqB7atsM52th', status: 'fldT89QSECRpdj6WR', pin: 'fldt6HP4RNSyfZ7BW', link: 'fld3bPLWBUd21I6Dn', lat: 'fldB5zdEyarMeQVOX', lng: 'fldJVBb6OE3h4luOs',
  cap: 'fld7Z7uftzRXstGWS', fac: 'fldT4Cl5KqpD2t4tJ', email: 'fldaOp9bR4Zo3mvsS', expected: 'fldIXK5dLodcjk1Va', photos: 'fldq65BQyGxRhqCDS' };

await t('a complete offer lands in Space offers as New, with the pin, and the contact gets an email', async function () {
  var r = await call(good());
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.match(r.body.id, /^SPC-[0-9A-F]{8}$/);
  var x = rows[rows.length - 1], f = x.fields;
  assert.equal(x.table, 'tblG1ToKrkIqtA06a');
  assert.equal(f[F.name], 'The Mango Shed'); assert.equal(f[F.status], 'New'); assert.equal(f[F.cap], 20); assert.equal(f[F.email], 'rui@example.com');
  assert.equal(f[F.lat], 15.612346); assert.equal(f[F.lng], 73.849877);
  assert.equal(f[F.pin], 'https://www.google.com/maps?q=15.612346,73.849877'); assert.equal(f[F.link], null);
  assert.deepEqual(f[F.fac], ['Wi-Fi', 'Toilets']);   /* unknown and repeated ticks dropped */
  assert.equal(f[F.expected], 3);
  assert.match(mails[mails.length - 1].subject, /studio offer/); assert.equal(mails[mails.length - 1].to, 'rui@example.com');
});

await t('a pasted map link alone is enough; coordinates in it fill in the pin', async function () {
  var r = await call(good({ lat: null, lng: null, mapLink: 'https://www.google.com/maps/place/Moira/@15.6101,73.8512,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d15.6093!4d73.8495' }));
  assert.equal(r.status, 200);
  var f = rows[rows.length - 1].fields;
  assert.equal(f[F.lat], 15.6093); assert.equal(f[F.lng], 73.8495);   /* the place itself (!3d!4d), not the view (@) */
  var s = await call(good({ lat: null, lng: null, mapLink: 'https://maps.app.goo.gl/AbC123xyz' }));
  assert.equal(s.status, 200);
  f = rows[rows.length - 1].fields;
  assert.equal(f[F.link], 'https://maps.app.goo.gl/AbC123xyz'); assert.equal(f[F.lat], null); assert.equal(f[F.pin], null);
  assert.deepEqual(S.coordsFromLink('https://www.openstreetmap.org/?mlat=15.61&mlon=73.85#map=17/15.61/73.85'), [15.61, 73.85]);
  assert.deepEqual(S.coordsFromLink('https://maps.google.com/?q=15.6,73.8'), [15.6, 73.8]);
});

await t('missing or wrong answers are refused with a reason each; nothing is saved', async function () {
  var before = rows.length;
  var r = await call(good({ name: '', desc: 'small', capacity: '0', lat: null, lng: null, mapLink: '', address: '', equipment: '', contact: '', email: 'nope', phone: '12', photos: 1, consent: false }));
  assert.equal(r.status, 422);
  ['name', 'Describe', 'host', 'pin', 'address', 'equipment', 'contact person', 'email', 'phone', 'Photos', 'Tick the box'].forEach(function (w) {
    assert.ok(r.body.errors.some(function (e) { return e.toLowerCase().indexOf(w.toLowerCase()) >= 0; }), 'expected an error about ' + w + ': ' + r.body.errors.join(' | '));
  });
  assert.equal((await call(good({ lat: 73.85, lng: 15.61 }))).status, 422);           /* swapped: not in India */
  assert.equal((await call(good({ mapLink: 'maps.google.com/x' }))).status, 422);     /* not a full address */
  assert.equal((await call(good({ photos: 11 }))).status, 422);
  assert.equal(rows.length, before);
});

await t('photos go into that row (Photos field), only as many as promised; residency kinds are refused', async function () {
  var r = await call(good({ photos: 2 })), id = r.body.id, up = r.body.upload, rec = rows[rows.length - 1].id;
  uploads.length = 0;
  assert.equal((await send(up, id, 'host', webp())).status, 400);
  assert.equal((await send(up, id, 'space', webp())).status, 200);
  assert.equal((await send(up, id, 'space', webp())).status, 200);
  assert.equal((await send(up, id, 'space', webp())).status, 409);
  assert.equal(uploads.length, 2);
  assert.ok(uploads.every(function (x) { return x.record === rec && x.field === F.photos; }));
  assert.match(uploads[1].name, /^space-2-spc-/);
  /* a residency proposal's link can't send space photos */
  var exp = Date.now() + 60e3, appId = 'APP-0000ABCD';
  assert.equal((await send({ exp: exp, sig: A.uploadSig(appId, exp) }, appId, 'space', webp())).status, 400);
});

await t('a bot that fills the hidden field gets "thanks" and nothing is saved', async function () {
  var before = rows.length, r = await call(good({ website: 'http://spam.example' }));
  assert.equal(r.status, 200); assert.equal(rows.length, before); assert.equal(r.body.upload, null);
});

await t('Airtable down: the host is told to try again, nothing half-saved', async function () {
  var keys = [...mem.keys()].length;
  airtableDown = true;
  try { var r = await call(good()); } finally { airtableDown = false; }
  assert.equal(r.status, 503); assert.match(r.body.message, /again/);
  assert.equal([...mem.keys()].length, keys);
});

await t('after the closing date the form says so', async function () {
  globalThis.__MBC_NOW = Date.parse('2026-12-25T10:00:00+05:30');
  try { var r = await call(good()); } finally { delete globalThis.__MBC_NOW; }
  assert.equal(r.status, 409); assert.match(r.body.message, /closed/);
});

console.log('\n' + ok + ' checks passed');
