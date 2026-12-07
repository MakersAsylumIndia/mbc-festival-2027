/* Studio Experiment proposals (apply.html → submit-form?form=apply, apply-photo), including a
   host who has a space: the space also lands in Space offers, linked to the proposal.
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
var rows = [], uploads = [], airtableDown = false, downTable = '', mails = [];
globalThis.__MBC_MAIL = async function (m) { mails.push(m); };
globalThis.fetch = async function (url, opt) {
  if (airtableDown || (downTable && url.indexOf(downTable) >= 0)) return new Response('{"error":{"type":"SERVER_ERROR"}}', { status: 503 });
  if (url.indexOf('https://content.airtable.com/') === 0) {
    var p = url.split('/'), b = JSON.parse(opt.body);
    uploads.push({ record: p[5], field: p[6], type: b.contentType, name: b.filename, size: Buffer.from(b.file, 'base64').length });
    return new Response('{"id":"' + p[5] + '"}', { status: 200 });
  }
  if (url.indexOf('https://api.airtable.com/') === 0) {
    var body = JSON.parse(opt.body);
    return new Response(JSON.stringify({ records: body.records.map(function (r) { var x = { id: 'recAPP' + rows.length, table: url.split('/')[5], fields: r.fields }; rows.push(x); return x; }) }), { status: 200 });
  }
  throw new Error('unexpected fetch ' + url);
};
process.env.AIRTABLE_TOKEN = 'pat_FAKE';
process.env.MBC_SECRET = 'test-secret-that-is-long-enough-0123456789';

var submit = (await import('../functions/submit-form.mjs')).default, photo = (await import('../functions/apply-photo.mjs')).default;
var L = await import('../lib/forms.mjs'), FT = (await import('../lib/airtable.mjs')).FORM_TABLES;
var AP = FT.apply, SP = FT.host;

var ok = 0;
async function t(name, f) { await f(); ok++; console.log('ok  ' + name); }
async function call(body) { var r = await submit(new Request('http://x/.netlify/functions/submit-form?form=apply', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })); return { status: r.status, body: await r.json() }; }
async function send(up, id, kind, bytes, sig) {
  var q = '?id=' + id + '&exp=' + up.exp + '&sig=' + (sig || up.sig) + '&kind=' + kind;
  var r = await photo(new Request('http://x/.netlify/functions/apply-photo' + q, { method: 'POST', headers: { 'Content-Type': 'image/webp' }, body: bytes }));
  return { status: r.status, body: await r.json() };
}
function webp(n) { var b = Buffer.alloc(n || 5000, 7); b.write('RIFF', 0); b.write('WEBP', 8); return b; }
function jpeg(n) { var b = Buffer.alloc(n || 5000, 9); b[0] = 0xFF; b[1] = 0xD8; b[2] = 0xFF; return b; }
function good(over) {
  return Object.assign({ name: 'Anita Kulkarni', email: 'Anita@Example.com', phone: '+91 98765 43210', links: ['https://instagram.com/anita.makes', 'anita.example.in'],
    bio: 'Textile engineer and teacher, Pune.', title: 'Soft circuits on handloom', about: 'Five days weaving conductive thread into handloom cloth, then building small wearable circuits with it.',
    ranBefore: 'Yes', slotPref: 'Afternoons (2:30–5:30 PM)', before: 'Twice in Pune, 2025.', fixed: '40,000', perHead: '3500', seats: '8', outcome: 'A working wearable piece each, and a shared sample book.',
    space: 'No, I need one', spaceNotes: 'ignored unless not sure',
    photos: { host: 1, work: 5 }, consent: true, website: '' }, over || {});
}
/* the same host, with a space of their own */
function withSpace(over) {
  return good(Object.assign({ space: 'Yes', spaceName: 'Anita’s loom room', spaceDesc: 'A 600 sq ft studio with two floor looms, a big table and good daylight from the east.',
    capacity: '10', place: { lat: 15.6101, lng: 73.8512, link: '' }, address: 'Near the church, Moira', facilities: ['Wi-Fi', 'Toilets'],
    equipment: 'Two floor looms, sewing machines, soldering irons.', photos: { host: 1, work: 4, space: 3 } }, over || {}));
}
function rowIn(table) { for (var i = rows.length - 1; i >= 0; i--) if (rows[i].table === table) return rows[i]; return null; }

await t('a complete proposal is saved to Residency applications as New, a copy is kept, and the host gets an email', async function () {
  var before = rows.length, r = await call(good());
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.match(r.body.id, /^APP-[0-9A-F]{8}$/);
  assert.equal(rows.length, before + 1);   /* no space, so no Space offers row */
  var x = rows[rows.length - 1], f = x.fields, c = AP.cols;
  assert.equal(x.table, 'tblxCtDMU7mrKcwAq'); assert.equal(f[AP.ref], r.body.id);
  assert.equal(f[AP.status], 'New'); assert.equal(f[c.title], 'Soft circuits on handloom'); assert.equal(f[c.email], 'anita@example.com');
  assert.equal(f[c.fixed], 40000); assert.equal(f[c.perHead], 3500); assert.equal(f[c.seats], 8);
  assert.equal(f[c.space], 'No'); assert.equal(f[c.ranBefore], true); assert.equal(f[c.slotPref], 'Afternoons'); assert.equal(f[c.before], 'Twice in Pune, 2025.'); assert.equal(f[AP.expected], 6);
  assert.equal(f[c.spaceNotes], null);   /* only asked when not sure */
  assert.equal(f[c.links], 'https://instagram.com/anita.makes\nhttps://anita.example.in');
  assert.ok(mem.has('apply/' + r.body.id));
  assert.match(mails[mails.length - 1].subject, /proposal/); assert.equal(mails[mails.length - 1].to, 'anita@example.com');
  assert.match(mails[mails.length - 1].text, /Soft circuits on handloom/);
});

await t('a host with a space: the space also lands in Space offers, same reference, linked to the proposal', async function () {
  var r = await call(withSpace());
  assert.equal(r.status, 200, JSON.stringify(r.body));
  var app = rowIn(AP.id), sp = rowIn(SP.id), s = sp.fields, c = SP.cols;
  assert.equal(app.fields[AP.ref], r.body.id); assert.equal(app.fields[AP.cols.space], 'Yes'); assert.equal(app.fields[AP.expected], 5);   /* host + work */
  assert.equal(s[SP.ref], r.body.id); assert.equal(s[SP.status], 'New');
  assert.deepEqual(s[FT.apply.also.link], [app.id]);
  assert.equal(s[c.spaceName], 'Anita’s loom room'); assert.equal(s[c.capacity], 10); assert.deepEqual(s[c.facilities], ['Wi-Fi', 'Toilets']);
  assert.equal(s[c.place.lat], 15.6101); assert.equal(s[c.place.pin], 'https://www.google.com/maps?q=15.6101,73.8512');
  assert.equal(s[c.contact], 'Anita Kulkarni'); assert.equal(s[c.role], 'Studio Experiment host');
  assert.equal(s[c.email], 'anita@example.com'); assert.equal(s[c.phone], '+91 98765 43210'); assert.equal(s[SP.expected], 3);
  assert.equal(mails.filter(function (m) { return m.to === 'anita@example.com'; }).length >= 1, true);
});

await t('photos go into the right rows: host and workshop photos to the proposal, space photos to its space; no extras', async function () {
  var r = await call(withSpace()), id = r.body.id, up = r.body.upload, app = rowIn(AP.id).id, sp = rowIn(SP.id).id;
  uploads.length = 0;
  assert.equal((await send(up, id, 'host', webp())).status, 200);
  assert.equal((await send(up, id, 'host', webp())).status, 409);   /* only one host photo */
  for (var i = 0; i < 4; i++) assert.equal((await send(up, id, 'work', i % 2 ? jpeg() : webp())).status, 200);
  assert.equal((await send(up, id, 'work', webp())).status, 409);
  for (i = 0; i < 3; i++) assert.equal((await send(up, id, 'space', webp())).status, 200);
  assert.equal((await send(up, id, 'space', webp())).status, 409);
  assert.equal(uploads.length, 8);
  assert.ok(uploads.slice(0, 5).every(function (x) { return x.record === app; }));
  assert.ok(uploads.slice(5).every(function (x) { return x.record === sp && x.field === SP.photos.space; }));
  assert.equal(uploads[0].field, AP.photos.host); assert.equal(uploads[1].field, AP.photos.work);
  assert.equal(uploads[0].type, 'image/webp'); assert.equal(uploads[2].type, 'image/jpeg');
  assert.deepEqual(JSON.parse(mem.get('apply/' + id)).got, { host: 1, work: 4, space: 3 });
});

await t('photo uploads need this answer\'s signature, in time, and real image bytes under 4 MB', async function () {
  var a = await call(good()), b = await call(good({ email: 'other@example.com' }));
  assert.equal((await send(a.body.upload, b.body.id, 'host', webp())).status, 403);        /* a's signature, b's proposal */
  assert.equal((await send(a.body.upload, a.body.id, 'host', webp(), 'f'.repeat(64))).status, 403);
  var old = { exp: Date.now() - 1000, sig: L.uploadSig(a.body.id, Date.now() - 1000) };
  assert.equal((await send(old, a.body.id, 'host', webp())).status, 403);                  /* expired */
  assert.equal((await send(a.body.upload, a.body.id, 'host', Buffer.from('<svg onload=alert(1)>' + 'x'.repeat(400)))).status, 415);
  assert.equal((await send(a.body.upload, a.body.id, 'host', webp(4 * 1024 * 1024 + 10))).status, 413);
  assert.equal((await send(a.body.upload, a.body.id, 'nope', webp())).status, 400);
  assert.equal((await send(a.body.upload, a.body.id, 'space', webp())).status, 409);       /* no space in this proposal */
  assert.equal((await send(a.body.upload, a.body.id, 'host', webp())).status, 200);
});

await t('missing or wrong answers are refused with a reason each; nothing is saved', async function () {
  var before = rows.length;
  var r = await call(good({ name: '', bio: 'hi', links: ['instagram'], title: '', about: 'short', fixed: '-5', perHead: 'abc', seats: '0', outcome: '', space: '', photos: { host: 0, work: 2 }, consent: false }));
  assert.equal(r.status, 422);
  ['name', 'about yourself', 'full web address', 'photo of yourself', 'title', 'about', 'Fixed cost', 'per participant', 'seats', 'come away', 'space', 'workshops', 'Tick the box'].forEach(function (w) {
    assert.ok(r.body.errors.some(function (e) { return e.toLowerCase().indexOf(w.toLowerCase()) >= 0; }), 'expected an error about ' + w + ': ' + r.body.errors.join(' | '));
  });
  assert.equal((await call(good({ photos: { host: 1, work: 11 } }))).status, 422);
  assert.equal((await call(good({ ranBefore: '' }))).status, 422);
  assert.equal((await call(good({ slotPref: '' }))).status, 422, 'the slot preference is required');
  assert.equal((await call(good({ slotPref: 'Evenings' }))).status, 422, 'only the listed slot preferences');
  /* with a space, the space questions must be answered too */
  var s = await call(withSpace({ spaceName: '', place: { lat: null, lng: null, link: '' }, photos: { host: 1, work: 0, space: 1 } }));
  assert.equal(s.status, 422);
  ['Give the space a name', 'Google Maps link', 'Photos of the space'].forEach(function (w) {
    assert.ok(s.body.errors.some(function (e) { return e.indexOf(w) >= 0; }), 'expected an error about ' + w + ': ' + s.body.errors.join(' | '));
  });
  assert.equal(rows.length, before);
});

await t('no workshop photos is fine; without a space the space answers and photos are dropped; "not sure" keeps the note', async function () {
  var r = await call(withSpace({ space: 'No, I need one', ranBefore: 'No, it’s new', photos: { host: 1, work: 0, space: 4 } }));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  var x = rows[rows.length - 1], f = x.fields, c = AP.cols;
  assert.equal(x.table, AP.id);
  assert.equal(f[c.space], 'No'); assert.equal(f[c.ranBefore], false); assert.equal(f[c.before], null); assert.equal(f[AP.expected], 1);
  assert.deepEqual(JSON.parse(mem.get('apply/' + r.body.id)).expect, { host: 1, work: 0, space: 0 });
  var n = await call(good({ space: 'Not sure yet', spaceNotes: 'Maybe the old school hall in Moira.' }));
  assert.equal(n.status, 200);
  f = rows[rows.length - 1].fields;
  assert.equal(f[c.space], 'Not sure'); assert.equal(f[c.spaceNotes], 'Maybe the old school hall in Moira.');
});

await t('a bot that fills the hidden field gets "thanks" and nothing is saved', async function () {
  var before = rows.length, r = await call(withSpace({ website: 'http://spam.example' }));
  assert.equal(r.status, 200); assert.equal(rows.length, before); assert.equal(r.body.upload, null);
});

await t('Airtable down: the applicant is told to try again, no copy kept and no upload link', async function () {
  var keys = [...mem.keys()].filter(function (k) { return k.indexOf('apply/') === 0; }).length;
  airtableDown = true;
  try { var r = await call(withSpace()); } finally { airtableDown = false; }
  assert.equal(r.status, 503); assert.match(r.body.message, /again/);
  /* the space row failing alone also stops it (the proposal row may exist; the team sees it as New) */
  downTable = SP.id;
  try { var s = await call(withSpace()); } finally { downTable = ''; }
  assert.equal(s.status, 503); assert.equal(s.body.upload, undefined);
  assert.equal([...mem.keys()].filter(function (k) { return k.indexOf('apply/') === 0; }).length, keys);
});

await t('after the closing date the form says so', async function () {
  globalThis.__MBC_NOW = Date.parse('2026-12-25T10:00:00+05:30');
  try { var r = await call(good()); } finally { delete globalThis.__MBC_NOW; }
  assert.equal(r.status, 409); assert.match(r.body.message, /closed/);
});

console.log('\n' + ok + ' checks passed');
