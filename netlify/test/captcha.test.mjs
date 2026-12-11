/* The "I'm not a robot" check on submit-form (captcha.mjs). Pretend Google, Airtable and email.
   No network. Run: npm test */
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
var rows = [], asked = [], google = 'up';
globalThis.__MBC_MAIL = async function () {};
globalThis.fetch = async function (url, opt) {
  if (url === 'https://www.google.com/recaptcha/api/siteverify') {
    var p = new URLSearchParams(opt.body); asked.push({ secret: p.get('secret'), response: p.get('response') });
    if (google === 'down') throw new Error('network');
    if (p.get('secret') !== 'test-recaptcha-secret') return new Response('{"success":false,"error-codes":["invalid-input-secret"]}', { status: 200 });
    if (p.get('response') === 'GOOD') return new Response('{"success":true,"hostname":"makebreakcreate.xyz"}', { status: 200 });
    if (p.get('response') === 'ELSEWHERE') return new Response('{"success":true,"hostname":"evil.example"}', { status: 200 });
    return new Response('{"success":false,"error-codes":["invalid-input-response"]}', { status: 200 });
  }
  if (url.indexOf('https://api.airtable.com/') === 0) {
    var body = JSON.parse(opt.body);
    return new Response(JSON.stringify({ records: body.records.map(function (r) { var x = { id: 'recC' + rows.length, fields: r.fields }; rows.push(x); return x; }) }), { status: 200 });
  }
  throw new Error('unexpected fetch ' + url);
};
process.env.AIRTABLE_TOKEN = 'pat_FAKE';
process.env.MBC_SECRET = 'test-secret-that-is-long-enough-0123456789';

var submit = (await import('../functions/submit-form.mjs')).default;
var ok = 0;
async function t(name, f) { await f(); ok++; console.log('ok  ' + name); }
async function call(body) { var r = await submit(new Request('http://x/.netlify/functions/submit-form?form=volunteer', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })); return { status: r.status, body: await r.json() }; }
function vol(over) {
  return Object.assign({ name: 'Kabir Shah', email: 'kabir@example.com', phone: '9822000000', age: '19', does: 'Student', school: 'Goa College of Engineering, mechanical',
    why: 'I want to learn from makers and help the festival run well.', interest: 'Electronics and setting up studios.', consent: true, website: '' }, over || {});
}

await t('without RECAPTCHA_SECRET the check is skipped and the form still works', async function () {
  delete process.env.RECAPTCHA_SECRET;
  var r = await call(vol());
  assert.equal(r.status, 200); assert.equal(asked.length, 0); assert.equal(rows.length, 1);
});

await t('with the secret: no tick, a fake tick or a tick from another site is turned away, nothing saved', async function () {
  process.env.RECAPTCHA_SECRET = 'test-recaptcha-secret';
  var r = await call(vol());
  assert.equal(r.status, 400); assert.equal(r.body.captcha, true); assert.match(r.body.message, /not a robot/);
  assert.equal(asked.length, 0, 'no tick: Google is not even asked');
  r = await call(vol({ captcha: 'FAKE' }));
  assert.equal(r.status, 400); assert.equal(r.body.captcha, true);
  r = await call(vol({ captcha: 'ELSEWHERE' }));
  assert.equal(r.status, 400);
  assert.equal(rows.length, 1, 'nothing new in Airtable');
  assert.equal(asked[0].secret, 'test-recaptcha-secret');
});

await t('a real tick goes through, and the tick itself is not saved', async function () {
  var r = await call(vol({ captcha: 'GOOD' }));
  assert.equal(r.status, 200); assert.equal(r.body.ok, true);
  assert.equal(rows.length, 2);
  assert.ok(!JSON.stringify(rows[1].fields).includes('GOOD'));
  assert.ok(!JSON.stringify(mem.get('apply/' + r.body.id)).includes('GOOD'));
});

await t('Google unreachable or a wrong secret: turned away with a retry message, not saved', async function () {
  google = 'down';
  var r = await call(vol({ captcha: 'GOOD' }));
  assert.equal(r.status, 503); assert.match(r.body.message, /couldn't check/);
  google = 'up'; process.env.RECAPTCHA_SECRET = 'wrong';
  r = await call(vol({ captcha: 'GOOD' }));
  assert.equal(r.status, 400);
  assert.equal(rows.length, 2);
  process.env.RECAPTCHA_SECRET = 'test-recaptcha-secret';
});

await t('the hidden bot field still gets a quiet "thanks" before Google is asked', async function () {
  var n = asked.length;
  var r = await call(vol({ website: 'spam.example' }));
  assert.equal(r.status, 200); assert.equal(asked.length, n); assert.equal(rows.length, 2);
});

console.log('\n' + ok + ' checks passed');
