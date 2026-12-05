/* Studio Experiment proposals (apply.html → apply-residency, apply-photo).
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
    uploads.push({ record: p[5], field: p[6], type: b.contentType, name: b.filename, size: Buffer.from(b.file, 'base64').length });
    return new Response('{"id":"' + p[5] + '"}', { status: 200 });
  }
  if (url.indexOf('https://api.airtable.com/') === 0) {
    var body = JSON.parse(opt.body);
    return new Response(JSON.stringify({ records: body.records.map(function (r) { var x = { id: 'recAPP' + rows.length, fields: r.fields }; rows.push(x); return x; }) }), { status: 200 });
  }
  throw new Error('unexpected fetch ' + url);
};
process.env.AIRTABLE_TOKEN = 'pat_FAKE';
process.env.MBC_SECRET = 'test-secret-that-is-long-enough-0123456789';

var apply = (await import('../functions/apply-residency.mjs')).default, photo = (await import('../functions/apply-photo.mjs')).default;
var A = await import('../functions/apply-residency.mjs');

var ok = 0;
async function t(name, f) { await f(); ok++; console.log('ok  ' + name); }
async function call(body) { var r = await apply(new Request('http://x/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })); return { status: r.status, body: await r.json() }; }
async function send(up, id, kind, bytes, sig) {
  var q = '?id=' + id + '&exp=' + up.exp + '&sig=' + (sig || up.sig) + '&kind=' + kind;
  var r = await photo(new Request('http://x/.netlify/functions/apply-photo' + q, { method: 'POST', headers: { 'Content-Type': 'image/webp' }, body: bytes }));
  return { status: r.status, body: await r.json() };
}
function webp(n) { var b = Buffer.alloc(n || 5000, 7); b.write('RIFF', 0); b.write('WEBP', 8); return b; }
function jpeg(n) { var b = Buffer.alloc(n || 5000, 9); b[0] = 0xFF; b[1] = 0xD8; b[2] = 0xFF; return b; }
function good(over) {
  return Object.assign({ name: 'Anita Kulkarni', email: 'Anita@Example.com', phone: '+91 98765 43210', links: ['https://instagram.com/anita.makes', 'https://anita.example.in'],
    bio: 'Textile engineer and teacher, Pune.', title: 'Soft circuits on handloom', about: 'Five days weaving conductive thread into handloom cloth, then building small wearable circuits with it.',
    ranBefore: true, before: 'Twice in Pune, 2025.', fixed: '40,000', perHead: '3500', seats: '8', outcome: 'A working wearable piece each, and a shared sample book.',
    space: 'yes', spaceWhere: 'Moira, near the church', spaceAbout: 'A 600 sq ft studio with two looms.', photos: { host: 1, work: 5 }, consent: true, website: '' }, over || {});
}

await t('a complete proposal is saved to Airtable as New, a copy is kept, and the host gets an email', async function () {
  var r = await call(good());
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.match(r.body.id, /^APP-[0-9A-F]{8}$/);
  var f = rows[rows.length - 1].fields;
  assert.equal(f.fld6n7LuneBKmT6Rd, 'New'); assert.equal(f.fldWcuftQxbzHzFx7, 'Soft circuits on handloom'); assert.equal(f.fldBlC3udQ3bAN5U3, 'anita@example.com');
  assert.equal(f.fldeTbH0EBonF2PXY, 40000); assert.equal(f.fld9YvqdxPJowZIic, 3500); assert.equal(f.fldKEm7JFvcl4gztO, 8);
  assert.equal(f.fldPcmZE5QL55ZKYx, 'Yes'); assert.equal(f.fldFpOLrAnHdEgueJ, true); assert.equal(f.fld0v9ua1CVZUrYV2, 6);
  assert.equal(f.fldmFnoigjtgwWjSU, 'https://instagram.com/anita.makes\nhttps://anita.example.in');
  assert.ok(mem.has('apply/' + r.body.id));
  assert.match(mails[mails.length - 1].subject, /proposal/); assert.equal(mails[mails.length - 1].to, 'anita@example.com');
});

await t('photos go into that row in Airtable: one host photo, then the workshop photos; no extras', async function () {
  var r = await call(good({ photos: { host: 1, work: 4 } })), id = r.body.id, up = r.body.upload, rec = rows[rows.length - 1].id;
  uploads.length = 0;
  assert.equal((await send(up, id, 'host', webp())).status, 200);
  assert.equal((await send(up, id, 'host', webp())).status, 409);   /* only one host photo */
  for (var i = 0; i < 4; i++) assert.equal((await send(up, id, 'work', i % 2 ? jpeg() : webp())).status, 200);
  var extra = await send(up, id, 'work', webp());
  assert.equal(extra.status, 409);
  assert.equal(uploads.length, 5);
  assert.ok(uploads.every(function (x) { return x.record === rec; }));
  assert.equal(uploads[0].field, 'fld48r6gpIoKT3DOD'); assert.equal(uploads[1].field, 'fldDdqTlbiwpbFITx');
  assert.equal(uploads[0].type, 'image/webp'); assert.equal(uploads[2].type, 'image/jpeg');
  assert.deepEqual(JSON.parse(mem.get('apply/' + id)).got, { host: 1, work: 4 });
});

await t('photo uploads need this application\'s signature, in time, and real image bytes under 4 MB', async function () {
  var a = await call(good()), b = await call(good({ email: 'other@example.com' }));
  assert.equal((await send(a.body.upload, b.body.id, 'host', webp())).status, 403);        /* a's signature, b's application */
  assert.equal((await send(a.body.upload, a.body.id, 'host', webp(), 'f'.repeat(64))).status, 403);
  var old = { exp: Date.now() - 1000, sig: A.uploadSig(a.body.id, Date.now() - 1000) };
  assert.equal((await send(old, a.body.id, 'host', webp())).status, 403);                  /* expired */
  assert.equal((await send(a.body.upload, a.body.id, 'host', Buffer.from('<svg onload=alert(1)>' + 'x'.repeat(400)))).status, 415);
  assert.equal((await send(a.body.upload, a.body.id, 'host', webp(4 * 1024 * 1024 + 10))).status, 413);
  assert.equal((await send(a.body.upload, a.body.id, 'nope', webp())).status, 400);
  assert.equal((await send(a.body.upload, a.body.id, 'host', webp())).status, 200);
});

await t('missing or wrong answers are refused with a reason each; nothing is saved', async function () {
  var before = rows.length;
  var r = await call(good({ name: '', bio: 'hi', links: ['instagram'], title: '', about: 'short', fixed: '-5', perHead: 'abc', seats: '0', outcome: '', space: '', photos: { host: 0, work: 2 }, consent: false }));
  assert.equal(r.status, 422);
  ['name', 'about yourself', 'full web address', 'photo of yourself', 'title', 'about', 'Fixed cost', 'per participant', 'seats', 'come away', 'space', 'Workshop photos', 'Tick the box'].forEach(function (w) {
    assert.ok(r.body.errors.some(function (e) { return e.toLowerCase().indexOf(w.toLowerCase()) >= 0; }), 'expected an error about ' + w + ': ' + r.body.errors.join(' | '));
  });
  assert.equal((await call(good({ space: 'yes', spaceWhere: '' }))).status, 422);
  assert.equal((await call(good({ photos: { host: 1, work: 11 } }))).status, 422);
  assert.equal(rows.length, before);
});

await t('no workshop photos is fine; no space means the space details are dropped', async function () {
  var r = await call(good({ photos: { host: 1, work: 0 }, space: 'no', spaceWhere: 'ignored', ranBefore: false, before: 'ignored' }));
  assert.equal(r.status, 200);
  var f = rows[rows.length - 1].fields;
  assert.equal(f.fldPcmZE5QL55ZKYx, 'No'); assert.equal(f.fldNMYjbu6GJRIlmI, ''); assert.equal(f.fldp8jOdo6IxhiTl2, ''); assert.equal(f.fld0v9ua1CVZUrYV2, 1);
});

await t('a bot that fills the hidden field gets "thanks" and nothing is saved', async function () {
  var before = rows.length, r = await call(good({ website: 'http://spam.example' }));
  assert.equal(r.status, 200); assert.equal(rows.length, before); assert.equal(r.body.upload, null);
});

await t('Airtable down: the applicant is told to try again, nothing half-saved', async function () {
  var keys = [...mem.keys()].filter(function (k) { return k.indexOf('apply/') === 0; }).length;
  airtableDown = true;
  try { var r = await call(good()); } finally { airtableDown = false; }
  assert.equal(r.status, 503); assert.match(r.body.message, /try|again|Send/i);
  assert.equal([...mem.keys()].filter(function (k) { return k.indexOf('apply/') === 0; }).length, keys);
});

await t('after the closing date the form says so', async function () {
  globalThis.__MBC_NOW = Date.parse('2026-12-25T10:00:00+05:30');
  try { var r = await call(good()); } finally { delete globalThis.__MBC_NOW; }
  assert.equal(r.status, 409); assert.match(r.body.message, /closed/);
});

console.log('\n' + ok + ' checks passed');
