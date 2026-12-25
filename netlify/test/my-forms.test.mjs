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
var rows = [], mails = [], down = false, appId, APPDATA, WITHSPACE;
process.env.MBC_ADMIN = 'admin@example.com';
globalThis.__MBC_MAIL = async function (m) { mails.push(m); };
globalThis.fetch = async function (url, opt) {
  if (url.indexOf('https://content.airtable.com/') === 0) return new Response('{}', { status: 200 });
  if (url.indexOf('https://api.airtable.com/') === 0 && down) return new Response('{}', { status: 503 });
  if (url.indexOf('https://api.airtable.com/') === 0 && !(opt && opt.body)) {   /* one row, by its id */
    var rec = url.split('/')[6].split('?')[0], hit = rows.filter(function (x) { return x.id === rec; })[0];
    return hit ? new Response(JSON.stringify({ id: hit.id, fields: hit.fields }), { status: 200 }) : new Response('{}', { status: 404 });
  }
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
FORMS.forms.apply.closes = FORMS.forms.host.closes = '2099-12-31';   /* their real closing dates have passed; these checks are about open forms */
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
var NOM = { category: 'Community Impact', by: 'Asha Rao', email: 'Asha@Example.com', phone: '+91 98450 11111', own: 'No, someone else\'s', makers: [{ name: 'Tomas D\'Souza', email: 'tomas@example.com', phone: '+91 98220 33333' }], name: 'Solar dryer for fish',
  desc: 'A low-cost solar dryer built from bamboo and recycled polycarbonate sheets for fishing families.',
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
    ranBefore: 'No, it’s new', slotPref: 'Either works', minAge: [], minSeats: '5', seats: '10', outcome: 'A woven, working circuit of their own.', space: 'No, I need one',
    photos: { host: 1 }, consent: true, website: '' };
  var r = await call('apply', APP); assert.equal(r.status, 200, JSON.stringify(r.body));
  var id = appId = r.body.id; APPDATA = APP;
  var spaceRows = function () { return rows.filter(function (x) { return x.table === FT.host.id && x.fields[FT.host.ref] === id; }); };
  assert.equal(spaceRows().length, 0);
  var withSpace = Object.assign({}, APP, { space: 'Yes', spaceName: 'The Mango Shed', spaceDesc: 'A tin-roofed shed with long tables, good daylight and power points along one wall.',
    capacity: '12', place: { lat: 15.61, lng: 73.85, link: '' }, address: 'Near the church, Moira', facilities: ['Wi-Fi'], equipment: 'Tables, chairs, two sewing machines.',
    photos: { host: 1, space: 2 } });
  WITHSPACE = withSpace;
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

/* ---------- the team has listed it: no more changes ---------- */
var NL = (await import('../lib/airtable.mjs')).LISTED;

await t('a nomination shown on the website can be seen but not changed; unticked, it can again', async function () {
  var R = row('nominate', ref); R.fields[NL.nominate.col] = true;
  var r = await call('nominate', nom({ name: 'Changed after listing' }), { edit: ref, as: 'asha@example.com' });
  assert.equal(r.status, 409); assert.match(r.body.message, /Maker Awards page/); assert.ok(r.body.locked);
  assert.equal(R.fields[FT.nominate.cols.name], 'Solar fish dryer', 'nothing written');
  var m = await mine(ref, 'asha@example.com');
  assert.equal(m.status, 200); assert.equal(m.body.open, false); assert.match(m.body.locked, /Maker Awards page/);
  var l = (await SUBS.listSubs('asha@example.com'))[0]; assert.equal(l.open, false); assert.ok(l.locked);
  R.fields[NL.nominate.col] = false;
  assert.equal((await mine(ref, 'asha@example.com')).body.open, true);
});

await t('if Airtable can\'t say whether it\'s listed, nothing is saved', async function () {
  down = true;
  try {
    var r = await call('nominate', nom({ name: 'While Airtable was down' }), { edit: ref, as: 'asha@example.com' });
    var m = await mine(ref, 'asha@example.com');
  } finally { down = false; }
  assert.equal(r.status, 503); assert.equal(m.status, 502, 'not 503: the form page treats 503 as "no server, preview"');
  assert.equal(row('nominate', ref).fields[FT.nominate.cols.name], 'Solar fish dryer');
});

await t('a proposal that drops its space: the Space offers row is marked "Withdrawn by host" and the admins hear', async function () {
  var S = rows.filter(function (x) { return x.table === FT.host.id && x.fields[FT.host.ref] === appId; })[0];
  S.fields[FT.host.status] = 'Talking';
  var before = mails.length;
  var r = await call('apply', Object.assign({}, APPDATA, { photos: { host: 1 } }), { edit: appId, as: 'rhea@example.com' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(S.fields[FT.host.status], 'Withdrawn by host'); assert.ok(S.fields[FT.host.edited]);
  assert.equal(S.fields[FT.host.cols.spaceName], 'The Mango Shed (back room)', 'the row is kept as it was, for the record');
  assert.equal(row('apply', appId).fields[FT.apply.cols.space], 'No', 'the proposal says no space');
  var alert = mails.slice(before).filter(function (m) { return /admin@example\.com/.test(m.to); })[0];
  assert.ok(alert, 'admins emailed'); assert.match(alert.subject, new RegExp(appId));
  assert.equal(JSON.parse(mem.get('apply/' + appId)).spaceWithdrawn, true);
  /* saving again without the space doesn't email again */
  var n = mails.length;
  assert.equal((await call('apply', Object.assign({}, APPDATA, { photos: { host: 1 } }), { edit: appId, as: 'rhea@example.com' })).status, 200);
  assert.equal(mails.length, n);
});

await t('offering the space again puts the same row back to New', async function () {
  var r = await call('apply', WITHSPACE, { edit: appId, as: 'rhea@example.com' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  var S = rows.filter(function (x) { return x.table === FT.host.id && x.fields[FT.host.ref] === appId; });
  assert.equal(S.length, 1, 'still one row'); assert.equal(S[0].fields[FT.host.status], 'New');
  assert.equal(JSON.parse(mem.get('apply/' + appId)).spaceWithdrawn, false);
});

await t('a proposal whose space is a Live residency\'s studio, or that became one, is locked', async function () {
  var S = rows.filter(function (x) { return x.table === FT.host.id && x.fields[FT.host.ref] === appId; })[0];
  S.fields[NL.host.col] = ['recLIVE1'];
  var r = await call('apply', Object.assign({}, APPDATA, { photos: { host: 1 } }), { edit: appId, as: 'rhea@example.com' });
  assert.equal(r.status, 409, 'can\'t drop a space the team has scheduled'); assert.match(r.body.message, /studio/);
  assert.equal(S.fields[FT.host.status], 'New');
  S.fields[NL.host.col] = [];
  row('apply', appId).fields[NL.apply.col] = ['recLIVE2'];
  var r2 = await call('apply', WITHSPACE, { edit: appId, as: 'rhea@example.com' });
  assert.equal(r2.status, 409); assert.match(r2.body.message, /Studio Experiment/);
  assert.equal((await mine(appId, 'rhea@example.com')).body.open, false);
});

await t('a co-host fills in their own card and can change the proposal; taken off it, they can\'t any more', async function () {
  var APP = Object.assign({}, APPDATA, { email: 'lead@example.com', minAge: [], photos: { host: 1 },
    coHosts: [{ name: 'Ravi Menon', email: 'ravi@example.com', phone: '+91 98200 11111' }] });
  var r = await call('apply', APP); assert.equal(r.status, 200, JSON.stringify(r.body)); var id = r.body.id;
  var m = await mine(id, 'ravi@example.com');
  assert.equal(m.status, 200); assert.equal(m.body.open, true); assert.equal(m.body.cohost, true);
  assert.equal((await mine(id, 'lead@example.com')).body.cohost, false);
  /* Ravi is emailed once, telling him to log in; later saves don't email him again */
  var toRavi = function () { return mails.filter(function (x) { return x.to === 'ravi@example.com'; }); };
  assert.equal(toRavi().length, 1); assert.match(toRavi()[0].subject, /co-host/); assert.match(toRavi()[0].text, /pass\.html#forms/);
  assert.match(toRavi()[0].text, /Rhea Kamat has named you/); assert.match(toRavi()[0].text, new RegExp(id));
  /* Ravi adds his links, a few lines and a photo */
  var mineToo = Object.assign({}, APP, { email: 'ravi@example.com', photos: { host: 1, cohost: 1 },
    coHosts: [{ name: 'Ravi Menon', email: 'ravi@example.com', phone: '+91 98200 11111', links: ['https://ravi.example.in'], bio: 'Builds sensors into clothes.' }] });
  var e = await call('apply', mineToo, { edit: id, as: 'ravi@example.com' });
  assert.equal(e.status, 200, JSON.stringify(e.body)); assert.ok(e.body.upload, 'an upload link for his photo');
  var a = JSON.parse(mem.get('apply/' + id));
  assert.equal(a.email, 'lead@example.com', 'still sent by the lead host'); assert.equal(a.data.coHosts[0].bio, 'Builds sensors into clothes.');
  assert.match(row('apply', id).fields.fldksj59IF0Hjlave, /About: Builds sensors into clothes\./);
  assert.equal(await send(e.body.upload, id, 'cohost&who=ravi%40example.com'), 200);
  assert.equal(JSON.parse(mem.get('apply/' + id)).data.coHosts[0].photo, true);
  /* the lead saves again: Ravi's photo stays marked as sent */
  var again = await call('apply', Object.assign({}, mineToo, { email: 'lead@example.com' }), { edit: id, as: 'lead@example.com' });
  assert.equal(again.status, 200); assert.equal(JSON.parse(mem.get('apply/' + id)).data.coHosts[0].photo, true);
  assert.equal(toRavi().length, 1, 'not emailed again');
  /* the lead takes Ravi off: he can't open or change it any more */
  assert.equal((await call('apply', Object.assign({}, APP, { coHosts: [] }), { edit: id, as: 'lead@example.com' })).status, 200);
  assert.equal((await mine(id, 'ravi@example.com')).status, 404);
  assert.equal((await call('apply', mineToo, { edit: id, as: 'ravi@example.com' })).status, 404);
  assert.equal((await SUBS.listSubs('ravi@example.com')).some(function (x) { return x.ref === id; }), false);
});

console.log('\n' + ok + ' checks passed');
