/* Feedback (lib/feedback.mjs, functions/feedback.mjs): a signed token per action, once per
   action, anonymous rows without name/email/reference that wait for the hourly run.
   Pretend Airtable and Blobs; no network. Run: npm test */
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
process.env.AIRTABLE_TOKEN = 'pat_FAKE';
process.env.MBC_SECRET = 'test-secret-that-is-long-enough-0123456789';
var FBT = 'tbl7EFZ4iq9L5gvBE', rows = [], down = false;
var C = { action: 'fld2bmyEaP8neAE0l', rating: 'fldFT9kHBrfkPvcHE', liked: 'fld7cbS6BDL1pj42Z', improve: 'fldZ7db4IT3s11ddz', sentAs: 'fld8Ni6VvjLbxQd8u', name: 'flddxBh4sZT5C1k5o', email: 'fldJ43w2F6o47zcUk', ref: 'fldVTEqAaCraGCDhY', date: 'fldJn9p7turP1yL7X' };
globalThis.fetch = async function (url, opt) {
  if (url.indexOf('https://api.airtable.com/') !== 0) throw new Error('unexpected fetch ' + url);
  assert.equal(url.split('/')[5].split('?')[0], FBT, 'feedback only writes to the Feedback table');
  if (down) return new Response('{}', { status: 503 });
  var b = JSON.parse(opt.body);
  return new Response(JSON.stringify({ records: b.records.map(function (r) { rows.push(r.fields); return { id: 'recF' + rows.length, fields: r.fields }; }) }), { status: 200 });
};

var FB = await import('../lib/feedback.mjs'), fn = (await import('../functions/feedback.mjs')).default;
var ok = 0;
async function t(name, f) { await f(); ok++; console.log('ok  ' + name); }
async function post(body) { var r = await fn(new Request('https://x/.netlify/functions/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), {}); return { status: r.status, body: await r.json() }; }
function queued() { return [...mem.keys()].filter(function (k) { return k.indexOf('fbq/') === 0; }); }

await t('tokens: signed, for a known action, can\'t be changed or reused after 3 days', async function () {
  var tk = FB.fbToken('market', 'MKT-AAAA1111', 'Sana Seller', 'Sana@Example.com');
  var d = FB.readToken(tk);
  assert.equal(d.k, 'market'); assert.equal(d.r, 'MKT-AAAA1111'); assert.equal(d.e, 'sana@example.com');
  var p = JSON.parse(Buffer.from(tk.split('.')[0], 'base64url').toString()); p.e = 'other@example.com';
  assert.equal(FB.readToken(Buffer.from(JSON.stringify(p)).toString('base64url') + '.' + tk.split('.')[1]), null, 'a changed email');
  assert.equal(FB.readToken(tk, Date.now() + 4 * 24 * 3600e3), null, 'expired');
  assert.equal(FB.fbToken('nope', 'X'), '', 'unknown action');
  assert.equal(FB.actionName('tickets'), 'Ticket purchase'); assert.equal(FB.actionName('stall'), 'Stall fee'); assert.equal(FB.actionName('market'), 'Sell at the Maker Market');
  assert.equal(FB.fbFor({ ref: 'MBC-1', buyer: { name: 'B', email: 'b@example.com' } }).length > 20, true);
});

await t('anonymous: no name, email or reference; waits for the hourly run; once per action', async function () {
  var tk = FB.fbToken('tickets', 'MBC-ANON1', 'Asha', 'asha@example.com');
  var r = await post({ t: tk, rating: 2, text: 'Payment page was slow', named: false });
  assert.equal(r.status, 200); assert.equal(rows.length, 0, 'not written straight away'); assert.equal(queued().length, 1);
  var q = JSON.parse(mem.get(queued()[0]));
  assert.equal(JSON.stringify(q).indexOf('asha'), -1); assert.equal(JSON.stringify(q).indexOf('MBC-ANON1'), -1);
  r = await post({ t: tk, rating: 5, text: 'again', named: true });
  assert.equal(r.status, 409); assert.equal(queued().length, 1, 'the second one is not kept');
  [...mem.keys()].filter(function (k) { return k.indexOf('fb/') === 0; }).forEach(function (k) { assert.equal(mem.get(k).indexOf('MBC-ANON1'), -1, 'the "already rated" mark has no reference'); });
  var f = await FB.flushFeedback();
  assert.equal(f.sent, 1); assert.equal(queued().length, 0);
  var row = rows[0];
  assert.equal(row[C.action], 'Ticket purchase'); assert.equal(row[C.rating], 2); assert.equal(row[C.improve], 'Payment page was slow'); assert.equal(row[C.liked], undefined);
  assert.equal(row[C.sentAs], 'Anonymous'); assert.equal(row[C.name], undefined); assert.equal(row[C.email], undefined); assert.equal(row[C.ref], undefined);
  assert.match(row[C.date], /^\d{4}-\d{2}-\d{2}$/);
});

await t('with name: the name, email and reference come from the token, written straight away; 4–5 goes to "liked"', async function () {
  rows.length = 0;
  var r = await post({ t: FB.fbToken('market', 'MKT-NAMED1', 'Sana Seller', 'sana@example.com'), rating: 5, text: 'Easy form', named: true, name: 'Someone Else', email: 'fake@example.com' });
  assert.equal(r.status, 200); assert.equal(rows.length, 1);
  var row = rows[0];
  assert.equal(row[C.sentAs], 'With name'); assert.equal(row[C.name], 'Sana Seller'); assert.equal(row[C.email], 'sana@example.com'); assert.equal(row[C.ref], 'MKT-NAMED1');
  assert.equal(row[C.liked], 'Easy form'); assert.equal(row[C.action], 'Sell at the Maker Market');
});

await t('bad input: no token, a wrong rating; Airtable down: kept for the next run', async function () {
  assert.equal((await post({ t: 'x.y', rating: 3 })).status, 403);
  var tk = FB.fbToken('volunteer', 'VOL-1', 'V', 'v@example.com');
  assert.equal((await post({ t: tk, rating: 0 })).status, 422); assert.equal((await post({ t: tk, rating: 3.5 })).status, 422);
  down = true; rows.length = 0;
  assert.equal((await post({ t: tk, rating: 3, named: true })).status, 200, 'still thanked');
  assert.equal(queued().length, 1); var f = await FB.flushFeedback(); assert.equal(f.failed, 1); assert.equal(queued().length, 1);
  down = false; f = await FB.flushFeedback(); assert.equal(f.sent, 1); assert.equal(rows[0][C.email], 'v@example.com');
  assert.equal((await post({ t: FB.fbToken('apply', 'APP-1'), rating: 4, named: true })).status, 200, 'no email in the token: sent anonymously');
});

console.log('\n' + ok + ' checks passed');
