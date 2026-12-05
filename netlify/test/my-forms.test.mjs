/* Seeing and changing a form after sending it (submit-form ?edit=, my-form, submissions.mjs,
   the login code for people who only sent a form). Pretend Airtable, email and Blobs; no
   network. Run: npm test */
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
/* Airtable rows, upserted on the Ref column like the real thing (fieldsToMergeOn) */
var rows = [], mails = [];
globalThis.__MBC_MAIL = async function (m) { mails.push(m); };
globalThis.fetch = async function (url, opt) {
  if (url.indexOf('https://content.airtable.com/') === 0) return new Response('{}', { status: 200 });
  if (url.indexOf('https://api.airtable.com/') === 0) {
    var body = JSON.parse(opt.body), table = url.split('/')[5].split('?')[0], on = (body.performUpsert || {}).fieldsToMergeOn || [];
    return new Response(JSON.stringify({ records: body.records.map(function (r) {
      var old = on.length && rows.filter(function (x) { return x.table === table && on.every(function (c) { return x.fields[c] === r.fields[c]; }); })[0];
      if (old) { Object.assign(old.fields, r.fields); return old; }
      var x = { id: 'recM' + rows.length, table: table, fields: Object.assign({}, r.fields) }; rows.push(x); return x;
    }) }), { status: 200 });
  }
  throw new Error('unexpected fetch ' + url);
};
process.env.AIRTABLE_TOKEN = 'pat_FAKE';
process.env.MBC_SECRET = 'test-secret-that-is-long-enough-0123456789';

var submit = (await import('../functions/submit-form.mjs')).default, myForm = (await import('../functions/my-form.mjs')).default;
var photo = (await import('../functions/apply-photo.mjs')).default;
var FORMS = (await import('../../site/forms-config.js')).default;
var FT = (await import('../lib/airtable.mjs')).FORM_TABLES;
var P = await import('../lib/passes.mjs'), SUBS = await import('../lib/submissions.mjs');

var ok = 0;
async function t(name, f) { await f(); ok++; console.log('ok  ' + name); }
function cookie(email) { return P.sessionCookie(email).split(';')[0]; }
async function call(form, body, opts) {
  opts = opts || {};
  var h = { 'Content-Type': 'application/json' }; if (opts.as) h.Cookie = cookie(opts.as);
  var r = await submit(new Request('http://x/.netlify/functions/submit-form?form=' + form + (opts.edit ? '&edit=' + opts.edit : ''), { method: 'POST', headers: h, body: JSON.stringify(body) }));
  return { status: r.status, body: await r.json() };
}
async function mine(ref, as) {
  var r = await myForm(new Request('http://x/.netlify/functions/my-form?ref=' + ref, { headers: as ? { Cookie: cookie(as) } : {} }));
  return { status: r.status, body: await r.json() };
}
async function send(up, id, kind) {
  var b = Buffer.alloc(5000, 7); b.write('RIFF', 0); b.write('WEBP', 8);
  var r = await photo(new Request('http://x/.netlify/functions/apply-photo?id=' + id + '&exp=' + up.exp + '&sig=' + up.sig + '&kind=' + kind, { method: 'POST', headers: { 'Content-Type': 'image/webp' }, body: b }));
  return r.status;
}
function row(form, ref) { return rows.filter(function (x) { return x.table === FT[form].id && x.fields[FT[form].ref] === ref; })[0]; }
var NOM = { category: 'Community Impact', by: 'Asha Rao', email: 'Asha@Example.com', phone: '+91 98450 11111', own: 'No, someone else\'s', name: 'Solar dryer for fish',
  makers: 'Tomas D\'Souza, Chapora', desc: 'A low-cost solar dryer built from bamboo and recycled polycarbonate sheets for fishing families.',
  problem: 'Fish spoils before it reaches the market.', open: 'No', source: '', link: '', stage: 'Prototype', impact: '', photos: { project: 2 }, consent: true, website: '' };
function nom(over) { return Object.assign(JSON.parse(JSON.stringify(NOM)), over || {}); }
var ref;

await t('a sent form is kept with its email; that email can now get a login code', async function () {
  assert.equal((await P.makeCode('asha@example.com')).skip, true, 'no pass and no form yet: no code');
  mem.delete('otp/asha@example.com');
  var r = await call('nominate', nom());
  assert.equal(r.status, 200, JSON.stringify(r.body)); ref = r.body.id;
  assert.equal(row('nominate', ref).fields[FT.nominate.cols.category], 'Community Impact');
  assert.match(mails[mails.length - 1].text, /pass\.html#forms/); assert.match(mails[mails.length - 1].text, /until 2027-01-11/);
  var a = JSON.parse(mem.get('apply/' + ref));
  assert.equal(a.email, 'asha@example.com'); assert.equal(a.data.name, 'Solar dryer for fish');
  assert.match((await P.makeCode('asha@example.com')).code, /^\d{6}$/);
  assert.equal((await P.makeCode('someone@example.com')).skip, true);
});

await t('My pass lists it: what it is, when, and until when it can change', async function () {
  var l = await SUBS.listSubs('asha@example.com');
  assert.equal(l.length, 1);
  assert.deepEqual([l[0].ref, l[0].form, l[0].noun, l[0].name, l[0].closes, l[0].open], [ref, 'nominate', 'Maker Awards nomination', 'Solar dryer for fish', '2027-01-11', true]);
  assert.deepEqual(await SUBS.listSubs('nobody@example.com'), []);
});

await t('only the person who sent it can open it', async function () {
  assert.equal((await mine(ref)).status, 401);
  assert.equal((await mine(ref, 'meera@example.com')).status, 404);
  assert.equal((await mine('NOM-00000000', 'asha@example.com')).status, 404);
  assert.equal((await mine('../person/x', 'asha@example.com')).status, 404);
  var r = await mine(ref, 'asha@example.com');
  assert.equal(r.status, 200); assert.equal(r.body.data.name, 'Solar dryer for fish'); assert.deepEqual(r.body.photos, { project: 2 }); assert.equal(r.body.open, true);
});

await t('changing it: new answers in the same row, Edited set, Status and Received untouched; the email can\'t change', async function () {
  var R = row('nominate', ref); R.fields[FT.nominate.status] = 'Shortlisted';
  var received = R.fields[FT.nominate.at], before = rows.length;
  assert.equal((await call('nominate', nom({ name: 'Solar fish dryer' }), { edit: ref })).status, 401, 'not logged in');
  assert.equal((await call('nominate', nom({ name: 'X' }), { edit: ref, as: 'meera@example.com' })).status, 404, 'someone else');
  assert.equal((await call('speak', nom(), { edit: ref, as: 'asha@example.com' })).status, 404, 'wrong form');
  var r = await call('nominate', nom({ name: 'Solar fish dryer', category: 'Sustainability & Repair', email: 'evil@example.com', photos: {} }), { edit: ref, as: 'asha@example.com' });
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.upload, null, 'no new photos, no upload link');
  assert.equal(rows.length, before, 'no new row');
  assert.equal(R.fields[FT.nominate.cols.name], 'Solar fish dryer'); assert.equal(R.fields[FT.nominate.cols.category], 'Sustainability & Repair');
  assert.equal(R.fields[FT.nominate.cols.email], 'asha@example.com');
  assert.equal(R.fields[FT.nominate.status], 'Shortlisted'); assert.equal(R.fields[FT.nominate.at], received);
  assert.ok(R.fields[FT.nominate.edited]); assert.equal(R.fields[FT.nominate.expected], 2, 'photos sent before still count');
  var a = JSON.parse(mem.get('apply/' + ref)); assert.equal(a.data.name, 'Solar fish dryer'); assert.ok(a.edited);
  assert.equal((await SUBS.listSubs('asha@example.com'))[0].name, 'Solar fish dryer');
});

await t('more photos can be added while changing it (an upload link for just those)', async function () {
  var a0 = JSON.parse(mem.get('apply/' + ref)); a0.got.project = 2; mem.set('apply/' + ref, JSON.stringify(a0));
  var r = await call('nominate', nom({ name: 'Solar fish dryer', photos: { project: 4 } }), { edit: ref, as: 'asha@example.com' });
  assert.equal(r.status, 200); assert.ok(r.body.upload);
  assert.equal(await send(r.body.upload, ref, 'project'), 200);
  assert.equal(await send(r.body.upload, ref, 'project'), 200);
  assert.equal(await send(r.body.upload, ref, 'project'), 409);
  assert.equal(row('nominate', ref).fields[FT.nominate.expected], 4);
  assert.equal((await call('nominate', nom({ category: '' }), { edit: ref, as: 'asha@example.com' })).status, 422, 'still checked like a new one');
});

await t('after the form closes, it can be seen but not changed', async function () {
  FORMS.forms.nominate.closes = '2026-12-01';
  try {
    var r = await call('nominate', nom({ name: 'Too late' }), { edit: ref, as: 'asha@example.com' });
    var m = await mine(ref, 'asha@example.com'), l = await SUBS.listSubs('asha@example.com');
  } finally { FORMS.forms.nominate.closes = '2027-01-11'; }
  assert.equal(r.status, 409); assert.equal(row('nominate', ref).fields[FT.nominate.cols.name], 'Solar fish dryer');
  assert.equal(m.status, 200); assert.equal(m.body.open, false); assert.equal(l[0].open, false);
});

await t('a proposal that gains a space while being changed gets a new, linked Space offers row', async function () {
  var APP = { name: 'Rhea Kamat', email: 'rhea@example.com', phone: '9876500000', links: ['rhea.example.in'], bio: 'Textile artist working with handloom weavers.',
    title: 'Soft circuits on handloom', about: 'Five days weaving conductive thread into handloom cloth, ending with a small exhibition of wearable circuits.',
    ranBefore: 'No, it’s new', fixed: '20000', perHead: '1500', seats: '10', outcome: 'A woven, working circuit of their own.', space: 'No, I need one',
    photos: { host: 1 }, consent: true, website: '' };
  var r = await call('apply', APP); assert.equal(r.status, 200, JSON.stringify(r.body));
  var id = r.body.id, spaceRows = function () { return rows.filter(function (x) { return x.table === FT.host.id && x.fields[FT.host.ref] === id; }); };
  assert.equal(spaceRows().length, 0);
  var withSpace = Object.assign({}, APP, { space: 'Yes', spaceName: 'The Mango Shed', spaceDesc: 'A tin-roofed shed with long tables, good daylight and power points along one wall.',
    capacity: '12', place: { lat: 15.61, lng: 73.85, link: '' }, address: 'Near the church, Moira', facilities: ['Wi-Fi'], equipment: 'Tables, chairs, two sewing machines.',
    photos: { host: 1, space: 2 } });
  var e = await call('apply', withSpace, { edit: id, as: 'rhea@example.com' });
  assert.equal(e.status, 200, JSON.stringify(e.body)); assert.ok(e.body.upload);
  assert.equal(spaceRows().length, 1);
  var S = spaceRows()[0];
  assert.equal(S.fields[FT.host.status], 'New', 'a new space row is New, like any other'); assert.deepEqual(S.fields[FT.apply.also.link], [row('apply', id).id]);
  assert.equal(JSON.parse(mem.get('apply/' + id)).records.space, S.id);
  assert.equal(await send(e.body.upload, id, 'space'), 200);
  var e2 = await call('apply', Object.assign({}, withSpace, { spaceName: 'The Mango Shed (back room)' }), { edit: id, as: 'rhea@example.com' });
  assert.equal(e2.status, 200); assert.equal(spaceRows().length, 1);
  assert.equal(S.fields[FT.host.cols.spaceName], 'The Mango Shed (back room)'); assert.ok(S.fields[FT.host.edited]);
});

console.log('\n' + ok + ' checks passed');
