/* Drafts of the website's forms (draft.mjs, drafts.mjs): saved half-done under the logged-in
   email, opened again, deleted once sent; a login code for anyone saving their first draft.
   Pretend Airtable, email and Blobs; no network. Run: npm test */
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

var submit = (await import('../functions/submit-form.mjs')).default, draftFn = (await import('../functions/draft.mjs')).default;
var sendCode = (await import('../functions/send-code.mjs')).default;
var FORMS = (await import('../../site/forms-config.js')).default;
var P = await import('../lib/passes.mjs'), D = await import('../lib/drafts.mjs'), A = await import('../lib/account.mjs');

var ok = 0;
async function t(name, f) { await f(); ok++; console.log('ok  ' + name); }
function cookie(email) { return P.sessionCookie(email).split(';')[0]; }
async function draft(method, q, body, as) {
  var h = { 'Content-Type': 'application/json' }; if (as) h.Cookie = cookie(as);
  var r = await draftFn(new Request('http://x/.netlify/functions/draft' + (q || ''), { method: method, headers: h, body: body ? JSON.stringify(body) : undefined }));
  return { status: r.status, body: await r.json() };
}
var NOM = { category: 'Community Impact', by: 'Asha Rao', email: 'asha@example.com', phone: '+91 98450 11111', own: 'No, someone else\'s', makers: [{ name: 'Tomas D\'Souza', email: 'tomas@example.com', phone: '+91 98220 33333' }], name: 'Solar dryer for fish',
  desc: 'A low-cost solar dryer built from bamboo and recycled polycarbonate sheets for fishing families.',
  problem: 'Fish spoils before it reaches the market.', open: 'No', source: '', link: '', stage: 'Prototype', impact: '', photos: { project: 2 }, consent: true, website: '' };
var id;

await t('saving a draft needs a login', async function () {
  assert.equal((await draft('POST', '', { form: 'nominate', data: { name: 'x' } })).status, 401);
  assert.equal((await draft('GET', '?form=nominate')).status, 401);
});

await t('a first-time drafter can get a login code (Save draft asks with draft: true); others still can\'t', async function () {
  var n = mails.length;
  var r = await sendCode(new Request('http://x/.netlify/functions/send-code', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'new@example.com' }) }));
  assert.equal(r.status, 200); assert.equal(mails.length, n, 'no pass, no form, no draft: no code');
  mem.delete('otp/new@example.com');
  r = await sendCode(new Request('http://x/.netlify/functions/send-code', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'new@example.com', draft: true }) }));
  assert.equal(r.status, 200); assert.equal(mails.length, n + 1, 'code emailed');
  assert.equal(mails[mails.length - 1].to, 'new@example.com');
});

await t('a half-done form saves: only its own questions, no photos, no checking', async function () {
  var r = await draft('POST', '', { form: 'nominate', data: { email: ' New@Example.com', name: 'Solar dryer', desc: '', evil: 'x', photos: { project: 3 }, makers: [{ name: 'T', email: 'not an email', '__proto__': 1 }] } }, 'new@example.com');
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.match(r.body.id, /^[a-f0-9]{16}$/); assert.equal(r.body.email, 'new@example.com');
  id = r.body.id;
  var g = await draft('GET', '?id=' + id, null, 'new@example.com');
  assert.equal(g.status, 200); assert.equal(g.body.form, 'nominate'); assert.equal(g.body.open, true);
  assert.deepEqual(g.body.data, { email: 'new@example.com', name: 'Solar dryer', desc: '', makers: [{ name: 'T', email: 'not an email' }] });
});

await t('the form\'s own email must be filled in, and be the logged-in email', async function () {
  var r = await draft('POST', '', { form: 'nominate', data: { name: 'No email yet' } }, 'new@example.com');
  assert.equal(r.status, 422);
  r = await draft('POST', '', { form: 'nominate', data: { email: 'someone.else@example.com', name: 'Other email' } }, 'new@example.com');
  assert.equal(r.status, 403); assert.equal(r.body.other, true, 'the page asks to confirm the form\'s email');
  assert.equal((await D.listDrafts('new@example.com')).length, 1, 'neither saved');
  assert.deepEqual(await D.listDrafts('someone.else@example.com'), []);
});

await t('nothing goes to Airtable for a draft', async function () {
  assert.equal(rows.length, 0);
});

await t('saving again updates the same draft; a new email can now log in (it has a draft)', async function () {
  var r = await draft('POST', '', { form: 'nominate', id: id, data: { email: 'new@example.com', name: 'Solar fish dryer' } }, 'new@example.com');
  assert.equal(r.status, 200); assert.equal(r.body.id, id);
  assert.equal((await draft('GET', '?id=' + id, null, 'new@example.com')).body.data.name, 'Solar fish dryer');
  mem.delete('otp/new@example.com');
  assert.match((await P.makeCode('new@example.com')).code, /^\d{6}$/);
  assert.equal((await draft('POST', '', { form: 'speak', id: id, data: { email: 'new@example.com' } }, 'new@example.com')).status, 404, 'a draft stays with its form');
});

await t('My pass and the form page list it', async function () {
  var l = (await draft('GET', '?form=nominate', null, 'new@example.com')).body.drafts;
  assert.equal(l.length, 1); assert.deepEqual([l[0].id, l[0].noun, l[0].name, l[0].open], [id, 'Maker Awards nomination', 'Solar fish dryer', true]);
  assert.deepEqual((await draft('GET', '?form=speak', null, 'new@example.com')).body.drafts, []);
  var me = await A.view('new@example.com', false);
  assert.equal(me.drafts.length, 1); assert.equal(me.drafts[0].id, id);
});

await t('nobody else can open, change or delete it', async function () {
  assert.equal((await draft('GET', '?id=' + id, null, 'meera@example.com')).status, 404);
  assert.equal((await draft('POST', '', { form: 'nominate', id: id, data: { email: 'meera@example.com', name: 'hijack' } }, 'meera@example.com')).status, 404);
  assert.equal((await draft('DELETE', '?id=' + id, null, 'meera@example.com')).status, 200);
  assert.equal((await draft('GET', '?id=' + id, null, 'new@example.com')).body.data.name, 'Solar fish dryer', 'still there');
  assert.equal((await draft('GET', '?id=../person/x', null, 'new@example.com')).status, 404);
  assert.equal((await draft('POST', '', { form: 'nominate', id: '../x', data: {} }, 'new@example.com')).status, 400);
  assert.equal((await draft('POST', '', { form: 'nope', data: {} }, 'new@example.com')).status, 404);
});

await t('too long, too many, or a closed form: not saved', async function () {
  assert.equal((await draft('POST', '', { form: 'nominate', data: { email: 'big@example.com', desc: 'x'.repeat(5000), problem: 'y'.repeat(5000), impact: 'z'.repeat(5000), source: 'w'.repeat(5000), name: 'v'.repeat(5000), by: 'u'.repeat(5000), category: 't'.repeat(5000), own: 's'.repeat(5000), stage: 'r'.repeat(5000), open: 'q'.repeat(5000), link: 'p'.repeat(5000), phone: 'o'.repeat(5000), makers: Array(30).fill({ name: 'm'.repeat(5000) }) } }, 'big@example.com')).status, 413);
  for (var i = 0; i < D.MAX_DRAFTS; i++) assert.equal((await draft('POST', '', { form: 'volunteer', data: { email: 'many@example.com' } }, 'many@example.com')).status, 200);
  assert.equal((await draft('POST', '', { form: 'volunteer', data: { email: 'many@example.com' } }, 'many@example.com')).status, 409);
  var was = FORMS.forms.nominate.closes; FORMS.forms.nominate.closes = '2026-12-01';
  try {
    assert.equal((await draft('POST', '', { form: 'nominate', id: id, data: { email: 'new@example.com' } }, 'new@example.com')).status, 409);
    assert.equal((await draft('GET', '?id=' + id, null, 'new@example.com')).body.open, false, 'still opens, marked closed');
  } finally { FORMS.forms.nominate.closes = was; }
});

await t('sending the form from the draft deletes the draft', async function () {
  var r = await submit(new Request('http://x/.netlify/functions/submit-form?form=nominate&draft=' + id, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie('new@example.com') }, body: JSON.stringify(Object.assign({}, NOM, { email: 'new@example.com' })) }));
  assert.equal(r.status, 200, JSON.stringify(await r.clone().json()));
  assert.equal((await draft('GET', '?id=' + id, null, 'new@example.com')).status, 404);
  assert.deepEqual(await D.listDrafts('new@example.com'), []);
});

await t('deleting a draft', async function () {
  var r = await draft('POST', '', { form: 'speak', data: { email: 'new@example.com', title: 'Repair' } }, 'new@example.com');
  assert.equal((await draft('DELETE', '?id=' + r.body.id, null, 'new@example.com')).status, 200);
  assert.equal((await draft('GET', '?id=' + r.body.id, null, 'new@example.com')).status, 404);
  assert.equal((await draft('DELETE', '?id=' + r.body.id, null, 'new@example.com')).status, 200, 'already gone is fine');
});

console.log('\n' + ok + ' draft checks passed');
