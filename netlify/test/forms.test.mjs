/* The simple forms (forms-config.js → submit-form, apply-photo): nominations, speakers,
   volunteers, partners. Pretend Airtable and email. No network. Run: npm test */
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
    uploads.push({ record: p[5], field: p[6], name: b.filename });
    return new Response('{"id":"' + p[5] + '"}', { status: 200 });
  }
  if (url.indexOf('https://api.airtable.com/') === 0) {
    var body = JSON.parse(opt.body);
    return new Response(JSON.stringify({ records: body.records.map(function (r) { var x = { id: 'recF' + rows.length, table: url.split('/')[5], fields: r.fields }; rows.push(x); return x; }) }), { status: 200 });
  }
  throw new Error('unexpected fetch ' + url);
};
process.env.AIRTABLE_TOKEN = 'pat_FAKE';
process.env.MBC_SECRET = 'test-secret-that-is-long-enough-0123456789';

var submit = (await import('../functions/submit-form.mjs')).default, photo = (await import('../functions/apply-photo.mjs')).default;
var FORMS = (await import('../../site/forms-config.js')).default;
var A = await import('../lib/airtable.mjs'), FT = A.FORM_TABLES;

var ok = 0;
async function t(name, f) { await f(); ok++; console.log('ok  ' + name); }
async function call(form, body) { var r = await submit(new Request('http://x/.netlify/functions/submit-form?form=' + form, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })); return { status: r.status, body: await r.json() }; }
async function send(up, id, kind) {
  var b = Buffer.alloc(5000, 7); b.write('RIFF', 0); b.write('WEBP', 8);
  var r = await photo(new Request('http://x/.netlify/functions/apply-photo?id=' + id + '&exp=' + up.exp + '&sig=' + up.sig + '&kind=' + kind, { method: 'POST', headers: { 'Content-Type': 'image/webp' }, body: b }));
  return { status: r.status, body: await r.json() };
}
function last() { return rows[rows.length - 1]; }
function col(form, k) { return last().fields[FT[form].cols[k]]; }
var GOOD = {
  nominate: { category: 'Sustainability & Repair', by: 'Asha Rao', email: 'Asha@Example.com', phone: '+91 98450 11111', own: 'No, someone else\'s', makers: [{ name: 'Tomas D\'Souza', email: 'Tomas@Example.com', phone: '+91 98220 33333' }], name: 'Solar dryer for fish',
    desc: 'A low-cost solar dryer built from bamboo and recycled polycarbonate sheets for fishing families.',
    problem: 'Fish spoils before it reaches the market.', open: 'Yes', source: 'github.com/example/dryer', link: '', stage: 'Deployed and in use',
    impact: '40 families, 2 tonnes dried a month.', photos: { project: 3 }, consent: true, website: '' },
  speak: { name: 'Meera Iyer', email: 'meera@example.com', phone: '9876543210', links: ['meera.example.in'], bio: 'Designer and repair-café organiser in Bengaluru.',
    photos: { speaker: 1 }, topic: 'Repair as a public service', fit: 'The festival is about making and breaking things; repair is where both meet in daily life.',
    why: 'Most of what we own is thrown away for want of a small fix; people can learn to start repair cafés.', consent: true, website: '' },
  volunteer: { name: 'Kabir Shah', email: 'kabir@example.com', phone: '9822000000', age: '19', does: 'Student', school: 'Goa College of Engineering, mechanical',
    org: 'ignored', other: 'ignored', why: 'I want to learn from makers and help the festival run well.', interest: 'Electronics and setting up studios.', consent: true, website: '' },
  partner: { contact: 'Neha Kapoor', role: 'CSR lead', email: 'neha@example.org', phone: '+91 22 4000 1234', org: 'Example Foundation', site: 'example.org',
    about: 'A foundation that funds skills programmes across western India.', links: ['https://example.org/report.pdf', 'linkedin.com/company/example'],
    amount: '5,00,000', why: 'Hands-on making builds skills that classrooms don\'t.', consent: true, website: '' }
};
function good(form, over) { return Object.assign(JSON.parse(JSON.stringify(GOOD[form])), over || {}); }

await t('a nomination lands in Award nominations with its answers; the source link gets https://', async function () {
  var r = await call('nominate', good('nominate'));
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.match(r.body.id, /^NOM-[0-9A-F]{8}$/); assert.ok(r.body.upload);
  assert.equal(last().table, FT.nominate.id);
  assert.equal(last().fields[FT.nominate.status], 'New'); assert.equal(last().fields[FT.nominate.ref], r.body.id); assert.equal(last().fields[FT.nominate.expected], 3);
  assert.equal(col('nominate', 'name'), 'Solar dryer for fish'); assert.equal(col('nominate', 'email'), 'asha@example.com');
  assert.equal(col('nominate', 'source'), 'https://github.com/example/dryer'); assert.equal(col('nominate', 'link'), null);
  assert.equal(col('nominate', 'stage'), 'Deployed and in use'); assert.equal(col('nominate', 'impact'), '40 families, 2 tonnes dried a month.');
  assert.match(mails[mails.length - 1].subject, /nomination/); assert.match(mails[mails.length - 1].text, /Solar dryer for fish/);
});

var NC = { nomName: 'fldAm54APMx5QNXIV', nomEmail: 'fldtgty16PSMRRiwU', nomPhone: 'fldaKeBg5fg2qG6l4', makers: 'fldSGOV6YuuAus3LU', contacts: 'fldsqzwfsrH31gh2V' };
function ncol(k) { return last().fields[NC[k]]; }
await t('someone else\'s project: each maker has their own name, email and phone; the first is the lead maker', async function () {
  assert.equal(ncol('nomName'), 'Tomas D\'Souza'); assert.equal(ncol('nomEmail'), 'tomas@example.com'); assert.equal(ncol('nomPhone'), '+91 9822033333');
  assert.equal(ncol('makers'), 'Tomas D\'Souza'); assert.equal(ncol('contacts'), 'Tomas D\'Souza · tomas@example.com · +91 9822033333');
  var r = await call('nominate', good('nominate', { makers: [] }));
  assert.equal(r.status, 422); assert.deepEqual(r.body.errors, ['Add the lead maker’s name, email and phone.']);
  r = await call('nominate', good('nominate', { makers: [{ name: 'Tomas D\'Souza', email: 'tomas@example.com', phone: '+91 98220 33333' }, { name: 'Ria', email: 'nope', phone: '' }] }));
  assert.equal(r.status, 422); assert.deepEqual(r.body.errors, ['Maker 2: add a valid email.', 'Maker 2: add a phone number.']);
  r = await call('nominate', good('nominate', { makers: [{ name: 'Tomas D\'Souza', email: 'tomas@example.com', phone: '+91 98220 33333' }, { name: 'Ria Naik', email: 'Ria@Example.com', phone: '9822044444' }, { name: '', email: '', phone: '' }] }));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(ncol('nomName'), 'Tomas D\'Souza'); assert.equal(ncol('makers'), 'Tomas D\'Souza\nRia Naik');
  assert.equal(ncol('contacts'), 'Tomas D\'Souza · tomas@example.com · +91 9822033333\nRia Naik · ria@example.com · +91 9822044444');
  var many = []; for (var i = 0; i < 9; i++) many.push({ name: 'Maker ' + i, email: 'm' + i + '@example.com', phone: '98220000' + i + '0' });
  assert.equal((await call('nominate', good('nominate', { makers: many }))).status, 422);
});
await t('your own project: you are maker 1 (not asked again); others who made it with you are optional', async function () {
  var r = await call('nominate', good('nominate', { own: 'Yes, it\'s mine', makers: [] }));
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(ncol('nomEmail'), null);
  assert.equal(ncol('makers'), 'Asha Rao'); assert.equal(ncol('contacts'), 'Asha Rao · asha@example.com · +91 9845011111');
  r = await call('nominate', good('nominate', { own: 'Yes, it\'s mine', makers: [], team: [{ name: 'Dev', email: 'dev@example.com', phone: '9822055555' }] }));
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(ncol('makers'), 'Asha Rao\nDev');
  r = await call('nominate', good('nominate', { own: 'Yes, it\'s mine', team: [{ name: 'Dev', email: '', phone: '' }] }));
  assert.equal(r.status, 422); assert.deepEqual(r.body.errors, ['Maker 2: add a valid email.', 'Maker 2: add a phone number.']);
});

await t('nomination follow-ups: no source link needed when it isn\'t open source; impact dropped before it\'s deployed', async function () {
  var r = await call('nominate', good('nominate', { open: 'No', source: '', stage: 'Prototype' }));
  assert.equal(r.status, 200);
  assert.equal(col('nominate', 'source'), null); assert.equal(col('nominate', 'impact'), null);
  assert.equal((await call('nominate', good('nominate', { open: 'Partly', source: '' }))).status, 422);
});

await t('nomination and speaker photos go into their rows; only as many as promised', async function () {
  var r = await call('nominate', good('nominate', { photos: { project: 2 } })), rec = last().id;
  uploads.length = 0;
  assert.equal((await send(r.body.upload, r.body.id, 'speaker')).status, 400);
  assert.equal((await send(r.body.upload, r.body.id, 'project')).status, 200);
  assert.equal((await send(r.body.upload, r.body.id, 'project')).status, 200);
  assert.equal((await send(r.body.upload, r.body.id, 'project')).status, 409);
  assert.ok(uploads.every(function (u) { return u.record === rec && u.field === FT.nominate.photos.project; }));
  var s = await call('speak', good('speak')), srec = last().id;
  assert.match(s.body.id, /^SPK-/);
  assert.equal((await send(s.body.upload, s.body.id, 'speaker')).status, 200);
  assert.equal((await send(s.body.upload, s.body.id, 'speaker')).status, 409);
  assert.equal(uploads[uploads.length - 1].record, srec); assert.equal(uploads[uploads.length - 1].field, FT.speak.photos.speaker);
  assert.match(uploads[uploads.length - 1].name, /^speaker-spk-/);
});

await t('a speaker needs a link, a bio, a photo, a topic and both reasons', async function () {
  assert.equal(col('speak', 'links'), 'https://meera.example.in');
  var r = await call('speak', good('speak', { links: [], bio: 'hi', photos: { speaker: 0 }, topic: '', fit: 'short', why: '' }));
  assert.equal(r.status, 422);
  ['link', 'a few lines about you: write at least 20', 'photo', 'topic', 'relevant to make break create: write at least 30 characters (you have 5)', 'hear'].forEach(function (w) { assert.ok(r.body.errors.some(function (e) { return e.toLowerCase().indexOf(w) >= 0; }), w + ': ' + r.body.errors.join(' | ')); });
});

await t('a volunteer: only the follow-up for what they do is kept; no photos, so no upload link', async function () {
  var r = await call('volunteer', good('volunteer'));
  assert.equal(r.status, 200); assert.match(r.body.id, /^VOL-/); assert.equal(r.body.upload, null);
  assert.equal(col('volunteer', 'age'), 19); assert.equal(col('volunteer', 'does'), 'Student');
  assert.equal(col('volunteer', 'school'), 'Goa College of Engineering, mechanical'); assert.equal(col('volunteer', 'org'), null); assert.equal(col('volunteer', 'other'), null);
  r = await call('volunteer', good('volunteer', { does: 'Working with an organisation', org: '' }));
  assert.equal(r.status, 422); assert.match(r.body.errors.join(' '), /where you work/);
  assert.equal((await call('volunteer', good('volunteer', { age: '9' }))).status, 422);
  assert.equal((await call('volunteer', good('volunteer', { age: '19.5' }))).status, 422);
});

await t('a partner: rupees with commas, website and links tidied', async function () {
  var r = await call('partner', good('partner'));
  assert.equal(r.status, 200); assert.match(r.body.id, /^PAR-/);
  assert.equal(col('partner', 'amount'), 500000); assert.equal(col('partner', 'site'), 'https://example.org');
  assert.equal(col('partner', 'links'), 'https://example.org/report.pdf\nhttps://linkedin.com/company/example');
  assert.equal(col('partner', 'org'), 'Example Foundation');
  assert.match(mails[mails.length - 1].text, /Example Foundation/);
  assert.equal((await call('partner', good('partner', { amount: 'lots' }))).status, 422);
  assert.equal((await call('partner', good('partner', { links: [] }))).status, 200);   /* links are optional here */
});

await t('every form: missing consent, bad email or phone are refused, nothing saved', async function () {
  var before = rows.length;
  for (var k of Object.keys(GOOD)) {
    var r = await call(k, good(k, { consent: false, email: 'nope', phone: '12' }));
    assert.equal(r.status, 422, k);
    assert.ok(r.body.errors.some(function (e) { return /Tick the box/.test(e); }), k);
    assert.ok(r.body.errors.some(function (e) { return /email/.test(e); }), k);
    assert.ok(r.body.errors.some(function (e) { return /phone/.test(e); }), k);
  }
  assert.equal(rows.length, before);
});

await t('every form question has an Airtable column', async function () {
  Object.keys(FORMS.forms).forEach(function (k) {
    /* a form with a linked row (a proposal's space) may answer into that table too */
    var tables = [FT[k]].concat(FT[k].also ? [FT[FT[k].also.form]] : []);
    FORMS.fields(FORMS.forms[k]).forEach(function (x) {
      if (x.t === 'info' || x.t === 'budget') return;   /* no answer */
      if (x.t === 'photos') assert.ok(tables.some(function (T) { return T.photos && T.photos[x.kind]; }), k + ' photos ' + x.kind);
      else assert.ok(tables.some(function (T) { return T.cols[x.k] || (T.derived || []).indexOf(x.k) >= 0; }), k + ' has no column for ' + x.k);
    });
  });
});

await t('unknown form, bot, Airtable down, closed form', async function () {
  assert.equal((await call('nope', {})).status, 404);
  assert.equal((await call('__proto__', {})).status, 404);
  var before = rows.length, b = await call('volunteer', good('volunteer', { website: 'http://spam' }));
  assert.equal(b.status, 200); assert.equal(rows.length, before);
  airtableDown = true;
  try { var d = await call('volunteer', good('volunteer')); } finally { airtableDown = false; }
  assert.equal(d.status, 503); assert.match(d.body.message, /again/);
  FORMS.forms.volunteer.closes = '2026-12-01';
  try { var c = await call('volunteer', good('volunteer')); } finally { FORMS.forms.volunteer.closes = null; }
  assert.equal(c.status, 409);
});

await t('phone numbers: a country code and the number, checked and kept as "+91 9876543210"', async function () {
  var P = FORMS.phone;
  assert.deepEqual(P('+91 98765 43210'), { v: '+91 9876543210', err: '' });
  assert.deepEqual(P('9876543210'), { v: '+91 9876543210', err: '' });          /* an older answer, without a code */
  assert.deepEqual(P('+44 07700 900123'), { v: '+44 7700900123', err: '' });   /* the 0 dialled inside the UK dropped */
  assert.deepEqual(P('+255712345678'), { v: '+255712345678', err: '' });       /* "Other": the whole number */
  assert.match(P('+91 12345').err, /10-digit Indian/);
  assert.match(P('+999 1234567').err, /country code/);
  assert.match(P('+33 1').err, /too short/);
  assert.match(P('12').err, /country code and the phone number/);
  assert.equal(FORMS.phoneJoin('91 IN', '098765 43210'), '+91 9876543210');
  assert.equal(FORMS.phoneJoin('91 IN', '+91 98765 43210'), '+91 9876543210');
  assert.equal(FORMS.phoneJoin('OTHER', '+255 712 345 678'), '+255712345678');
  assert.equal(FORMS.phoneJoin('91 IN', ''), '');
  assert.deepEqual(FORMS.phoneSplit('+1 4155550100'), { cc: '1 US', num: '4155550100' });
  assert.deepEqual(FORMS.phoneSplit('98765 43210'), { cc: '91 IN', num: '9876543210' });
  var r = await call('speak', good('speak', { phone: '+91 12345' }));
  assert.equal(r.status, 422); assert.deepEqual(r.body.errors, ['Enter a 10-digit Indian phone number.']);
  r = await call('nominate', good('nominate', { makers: [{ name: 'Tomas D\'Souza', email: 'tomas@example.com', phone: '+999 123456' }] }));
  assert.equal(r.status, 422); assert.deepEqual(r.body.errors, ['Maker 1: pick the phone number’s country code from the list.']);
});

console.log('\n' + ok + ' checks passed');
