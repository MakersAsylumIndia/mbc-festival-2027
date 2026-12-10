/* The Maker Market: the stall form (market.html), the pay link once the team approves a stall,
   paying on stall.html, and the stall going on The Festival page once paid.
   Pretend Airtable, Razorpay and email. No network, no real orders. Run: npm test */
import assert from 'node:assert/strict';

var mem = new Map();
globalThis.__MBC_LOCK_WAIT = 1;
globalThis.__MBC_RATE = false;
globalThis.__MBC_PAY_WAIT = 1;
globalThis.__MBC_STORE = {
  get: async function (k) { return mem.has(k) ? JSON.parse(mem.get(k)) : null; },
  setJSON: async function (k, v) { mem.set(k, JSON.stringify(v)); },
  delete: async function (k) { mem.delete(k); },
  list: async function (o) { return { blobs: [...mem.keys()].filter(function (k) { return k.indexOf(o.prefix) === 0; }).map(function (k) { return { key: k }; }) }; }
};
var mails = [];
globalThis.__MBC_MAIL = async function (m) { mails.push(m); };

/* pretend Airtable: tables of rows, upsert on a column, PATCH by id, POST */
var TB = {}, nid = 0;
function tbl(id) { return TB[id] || (TB[id] = []); }
/* pretend Razorpay: orders and payments */
var orders = {}, pays = {}, nOrder = 0, captures = 0;
function rz(body, status) { return new Response(JSON.stringify(body), { status: status || 200 }); }
globalThis.fetch = async function (url, opt) {
  opt = opt || {}; var m = opt.method || 'GET';
  if (url.indexOf('https://content.airtable.com/') === 0) return rz({ id: 'x' });
  if (url.indexOf('https://api.airtable.com/') === 0) {
    var u = new URL(url), p = u.pathname.split('/'), table = p[3], rec = p[4], rows = tbl(table);
    if (m === 'GET' && rec) { var one = rows.filter(function (r) { return r.id === rec; })[0]; return one ? rz(one) : rz({}, 404); }
    if (m === 'GET') return rz({ records: rows });
    var b = JSON.parse(opt.body), out = [];
    b.records.forEach(function (r) {
      var hit = b.performUpsert ? rows.filter(function (x) { return b.performUpsert.fieldsToMergeOn.every(function (k) { return x.fields[k] === r.fields[k]; }); })[0]
        : r.id ? rows.filter(function (x) { return x.id === r.id; })[0] : null;
      if (hit) Object.assign(hit.fields, r.fields); else { hit = { id: 'rec' + (++nid), fields: Object.assign({}, r.fields) }; rows.push(hit); }
      out.push(hit);
    });
    return rz({ records: out });
  }
  if (url.indexOf('https://api.razorpay.com/') === 0) {
    var q = new URL(url).pathname.split('/');   /* ['', 'v1', 'orders' | 'payments', id, ...] */
    if (q[2] === 'orders' && m === 'POST') { var ob = JSON.parse(opt.body), o = { id: 'order_S' + (++nOrder), amount: ob.amount, currency: ob.currency, receipt: ob.receipt, notes: ob.notes }; orders[o.id] = o; return rz(o); }
    if (q[2] === 'orders' && q[4] === 'payments') return rz({ items: Object.values(pays).filter(function (x) { return x.order_id === q[3]; }) });
    if (q[2] === 'payments' && q[4] === 'capture') { var pc = pays[q[3]]; captures++; pc.status = 'captured'; return rz(pc); }
    if (q[2] === 'payments') return pays[q[3]] ? rz(pays[q[3]]) : rz({ error: { description: 'no such payment' } }, 404);
  }
  throw new Error('unexpected fetch ' + url);
};
process.env.AIRTABLE_TOKEN = 'pat_FAKE';
process.env.MBC_SECRET = 'test-secret-that-is-long-enough-0123456789';
process.env.RAZORPAY_KEY_ID = 'rzp_test_FAKE'; process.env.RAZORPAY_KEY_SECRET = 'fake-key-secret'; process.env.RAZORPAY_WEBHOOK_SECRET = 'fake-webhook-secret';
process.env.SMTP_HOST = 'smtp.example.com'; process.env.SMTP_USER = 'u'; process.env.SMTP_PASS = 'p';
process.env.SITE_URL = 'https://makebreakcreate.xyz';

var submit = (await import('../functions/submit-form.mjs')).default;
var pay = (await import('../functions/stall-pay.mjs')).default;
var photo = (await import('../functions/apply-photo.mjs')).default;
var hook = (await import('../functions/razorpay-webhook.mjs')).default;
var FORMS = (await import('../../site/forms-config.js')).default;
var TICKETS = (await import('../../site/tickets-config.js')).default;
var A = await import('../lib/airtable.mjs'), FT = A.FORM_TABLES;
var S = await import('../lib/stalls.mjs');
var { hmac } = await import('../lib/core.mjs');

var MK = FT.market, LINEUP = 'tblLBGYnwVIkOScf1';
var C = { fee: 'fldYbtqi1p5aYmJcH', sent: 'fldkXGu299nZKAGxK', paidAt: 'fldlnaCcPB2sSpqRJ', payId: 'fldiwQ6QLyEjUwRhy', amount: 'fldHdhdKUyfSssyKY', lineup: 'fld8ZufmawdKgFpHu' };
var L = { name: 'fldZIhNRJP0m9G3cp', status: 'fldPN3zjWDtjsdpLv', type: 'fldrooYZNcTWIftRw', category: 'fldWNbyMjH9pzTMui', day: 'fldc8JTVr5ZzmlQiY', about: 'fld8sA9u5wbFWrvNZ', photo: 'fldSDfE7Ag0GQXRM0', links: 'fldIYCO5VFFVjoJcH' };

var ok = 0;
async function t(name, f) { await f(); ok++; console.log('ok  ' + name); }
async function form(body) { var r = await submit(new Request('http://x/.netlify/functions/submit-form?form=market', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })); return { status: r.status, body: await r.json() }; }
async function get(ref, tok) { var r = await pay(new Request('http://x/.netlify/functions/stall-pay?ref=' + encodeURIComponent(ref) + '&t=' + encodeURIComponent(tok), { method: 'GET' })); return { status: r.status, body: await r.json() }; }
async function post(b) { var r = await pay(new Request('http://x/.netlify/functions/stall-pay', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) })); return { status: r.status, body: await r.json() }; }
function row(ref) { return tbl(MK.id).filter(function (r) { return r.fields[MK.ref] === ref; })[0]; }
function col(ref, k) { return row(ref).fields[MK.cols[k]]; }
function approve(ref) { var r = row(ref); r.fields[MK.status] = 'Approved'; addPhotos(r); }
function addPhotos(r) {
  r.fields[MK.photos.logo] = [{ id: 'attLogo', url: 'https://dl.airtable.com/logo.png', type: 'image/png', size: 100 }];
  r.fields[MK.photos.products] = [1, 2, 3].map(function (i) { return { id: 'attP' + i, url: 'https://dl.airtable.com/p' + i + '.jpg', type: 'image/jpeg', size: 100 }; });
}
function payFor(orderId, status, amount) { var id = 'pay_S' + Object.keys(pays).length; pays[id] = { id: id, order_id: orderId, status: status, amount: amount, currency: 'INR' }; return id; }
function signed(orderId, payId) { return { action: 'verify', razorpay_order_id: orderId, razorpay_payment_id: payId, razorpay_signature: hmac('fake-key-secret', orderId + '|' + payId) }; }
var GOOD = { name: 'Leela Pinto', email: 'Leela@Example.com', phone: '+91 98220 12345', stallName: 'Pinto Pottery', brand: 'Registered business', legal: 'Pinto Pottery LLP',
  gstin: '30ABCDE1234F1Z5', links: ['instagram.com/pintopottery'], category: 'Craft & textiles', products: 'Hand-thrown stoneware mugs, bowls and planters, glazed with local clays and ash.',
  prices: '₹300 to ₹4,000', days: 'Both days', notes: '', photos: { logo: 1, products: 4 }, consent: true, website: '' };
function good(over) { return Object.assign(JSON.parse(JSON.stringify(GOOD)), over || {}); }

var ref, ref2;
await t('a stall application lands in Maker Market applications with its answers', async function () {
  var r = await form(good());
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.match(r.body.id, /^MKT-[0-9A-F]{8}$/); ref = r.body.id;
  assert.equal(row(ref).fields[MK.status], 'New'); assert.equal(row(ref).fields[MK.expected], 5);
  assert.equal(col(ref, 'stallName'), 'Pinto Pottery'); assert.equal(col(ref, 'email'), 'leela@example.com'); assert.equal(col(ref, 'legal'), 'Pinto Pottery LLP');
  assert.equal(col(ref, 'links'), 'https://instagram.com/pintopottery'); assert.equal(col(ref, 'days'), 'Both days'); assert.equal(col(ref, 'category'), 'Craft & textiles');
  assert.match(mails[mails.length - 1].text, /Nothing is charged now/);
});

await t('the logo and product photos upload into the stall\'s row (product clips too; the logo stays a picture)', async function () {
  var r = await form(good({ email: 'clips@example.com' })), up = r.body.upload;
  async function send(kind, bytes) {
    var q = '?id=' + r.body.id + '&exp=' + up.exp + '&sig=' + up.sig + '&kind=' + kind;
    return (await photo(new Request('http://x/.netlify/functions/apply-photo' + q, { method: 'POST', body: bytes }))).status;
  }
  var webp = Buffer.alloc(5000, 7); webp.write('RIFF', 0); webp.write('WEBP', 8);
  var mp4 = Buffer.alloc(5000, 3); mp4.writeUInt32BE(24, 0); mp4.write('ftypisom', 4);
  assert.equal(await send('logo', mp4), 415);
  assert.equal(await send('logo', webp), 200);
  assert.equal(await send('products', mp4), 200);
  assert.equal(await send('products', webp), 200);
});

await t('the questions: registered-business details only when registered; logo optional; at least 3 product photos', async function () {
  var r = await form(good({ brand: 'Just me', legal: 'ignored', gstin: 'ignored', photos: { logo: 0, products: 3 }, days: 'Sat 23 Jan' }));
  assert.equal(r.status, 200, JSON.stringify(r.body)); ref2 = r.body.id;
  assert.equal(col(ref2, 'legal'), null); assert.equal(col(ref2, 'gstin'), null);
  r = await form(good({ legal: '', gstin: '30ABC' }));
  assert.equal(r.status, 422); assert.deepEqual(r.body.errors, ['Add the registered business name.', 'A GSTIN has 15 letters and numbers.']);
  r = await form(good({ photos: { logo: 1, products: 2 } }));
  assert.equal(r.status, 422); assert.deepEqual(r.body.errors, ['Add at least 3 photos of your products.']);
  r = await form(good({ days: 'Every day', category: 'Spaceships' }));
  assert.equal(r.status, 422); assert.deepEqual(r.body.errors, ['Choose what kind of stall it is.', 'Choose your days.']);
});

await t('the stall kinds match The Festival page; the fee comes from tickets-config.js', async function () {
  assert.deepEqual(FORMS.stallKinds, ['Makers & hardware', 'Craft & textiles', 'Art & prints', 'Books & zines', 'Food & drink', 'Repair & reuse', 'Other']);
  assert.equal(TICKETS.stall.perDay, 1500);
  assert.equal(S.stallFee('Both days'), 3000); assert.equal(S.stallFee('Sat 23 Jan'), 1500); assert.equal(S.stallFee('Sun 24 Jan'), 1500);
});

await t('nothing to pay until the team approves; a wrong or missing link shows nothing', async function () {
  var r = await get(ref, S.payToken(ref));
  assert.equal(r.status, 200); assert.equal(r.body.stage, 'closed'); assert.equal(r.body.fee, 3000);
  assert.equal((await post({ action: 'order', ref: ref, t: S.payToken(ref) })).status, 409);
  assert.equal((await get(ref, 'nope')).status, 404);
  assert.equal((await get(ref, S.payToken(ref2))).status, 404, 'another stall\'s link');
  assert.equal(Object.keys(orders).length, 0);
  var n = mails.length; await S.syncStalls(function () { return true; });
  assert.equal(mails.length, n, 'no pay link before approval');
});

await t('once approved: one pay-link email, the fee and time noted, never sent twice', async function () {
  approve(ref); var n = mails.length;
  var d = await S.syncStalls(function () { return true; });
  assert.equal(d.links, 1); assert.equal(mails.length, n + 1);
  var m = mails[mails.length - 1];
  assert.equal(m.to, 'leela@example.com'); assert.match(m.subject, /approved/); assert.match(m.text, /₹3,000/);
  assert.ok(m.text.indexOf('https://makebreakcreate.xyz/stall.html?ref=' + ref + '&t=' + S.payToken(ref)) >= 0);
  assert.equal(row(ref).fields[C.fee], 3000); assert.ok(row(ref).fields[C.sent]);
  await S.syncStalls(function () { return true; });
  assert.equal(mails.length, n + 1, 'not sent again');
});

await t('an approved stall can\'t change its answers any more', async function () {
  assert.equal(await A.listedWhy([{ form: 'market', rec: row(ref).id }]), 'the team has approved your stall');
  assert.equal(await A.listedWhy([{ form: 'market', rec: row(ref2).id }]), '');
});

var order1;
await t('the pay page: the stall and its fee; Pay makes a Razorpay order for exactly the fee', async function () {
  var r = await get(ref, S.payToken(ref));
  assert.equal(r.body.stage, 'due'); assert.equal(r.body.stallName, 'Pinto Pottery'); assert.equal(r.body.days, 'Both days');
  r = await post({ action: 'order', ref: ref, t: S.payToken(ref) });
  assert.equal(r.status, 200, JSON.stringify(r.body)); order1 = r.body.orderId;
  assert.equal(r.body.amount, 300000); assert.equal(orders[order1].amount, 300000); assert.equal(orders[order1].receipt, ref);
  assert.equal(r.body.prefill.email, 'leela@example.com');
  assert.equal((await post({ action: 'order', ref: ref, t: 'nope' })).status, 404);
});

await t('a faked or failed payment doesn\'t mark it paid', async function () {
  var p = payFor(order1, 'failed', 300000);
  var r = await post(Object.assign(signed(order1, p), { razorpay_signature: 'f'.repeat(64) }));
  assert.equal(r.status, 400);
  r = await post(signed(order1, p));
  assert.equal(r.status, 402); assert.equal(row(ref).fields[MK.status], 'Approved');
  var wrong = payFor(order1, 'captured', 100);
  r = await post(signed(order1, wrong));
  assert.equal(r.status, 402, 'wrong amount'); assert.equal(row(ref).fields[MK.status], 'Approved');
  delete pays[p]; delete pays[wrong];
});

await t('paid: collected, the row turns Paid, the stall goes on The Festival page with its photos, and a receipt', async function () {
  var p = payFor(order1, 'authorized', 300000), n = mails.length, c = captures;
  var r = await post(signed(order1, p));
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(captures, c + 1, 'collected');
  var f = row(ref).fields;
  assert.equal(f[MK.status], 'Paid'); assert.equal(f[C.payId], p); assert.equal(f[C.amount], 3000); assert.ok(f[C.paidAt]);
  var lu = tbl(LINEUP); assert.equal(lu.length, 1); assert.deepEqual(f[C.lineup], [lu[0].id]);
  var g = lu[0].fields;
  assert.equal(g[L.name], 'Pinto Pottery'); assert.equal(g[L.type], 'Stall'); assert.equal(g[L.status], 'Live'); assert.equal(g[L.category], 'Craft & textiles');
  assert.equal(g[L.day], 'Both days'); assert.match(g[L.about], /stoneware/); assert.equal(g[L.links], 'https://instagram.com/pintopottery');
  assert.deepEqual(g[L.photo].map(function (x) { return x.url; }), ['https://dl.airtable.com/logo.png', 'https://dl.airtable.com/p1.jpg', 'https://dl.airtable.com/p2.jpg', 'https://dl.airtable.com/p3.jpg']);
  assert.equal(mails.length, n + 1); assert.match(mails[n].subject, /Stall fee received/); assert.equal(mails[n].to, 'leela@example.com');
  assert.equal((await get(ref, S.payToken(ref))).body.stage, 'paid');
});

await t('confirmed again (browser retry, then the webhook): nothing happens twice; no new order once paid', async function () {
  var p = Object.keys(pays).filter(function (k) { return pays[k].order_id === order1 && pays[k].status === 'captured'; })[0], n = mails.length;
  assert.equal((await post(signed(order1, p))).status, 200);
  var ev = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: pays[p] } } });
  var w = await hook(new Request('http://x/.netlify/functions/razorpay-webhook', { method: 'POST', headers: { 'x-razorpay-signature': hmac('fake-webhook-secret', ev) }, body: ev }));
  assert.equal(w.status, 200);
  assert.equal(tbl(LINEUP).length, 1); assert.equal(mails.length, n);
  var r = await post({ action: 'order', ref: ref, t: S.payToken(ref) });
  assert.equal(r.status, 409); assert.equal(r.body.paid, true);
});

await t('the tab closed after paying: the webhook finishes it', async function () {
  approve(ref2); await S.syncStalls(function () { return true; });
  var o = (await post({ action: 'order', ref: ref2, t: S.payToken(ref2) })).body;
  assert.equal(o.amount, 150000, 'one day');
  var p = payFor(o.orderId, 'captured', 150000);
  var ev = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: pays[p] } } });
  var w = await hook(new Request('http://x/.netlify/functions/razorpay-webhook', { method: 'POST', headers: { 'x-razorpay-signature': hmac('fake-webhook-secret', ev) }, body: ev }));
  assert.equal(w.status, 200);
  assert.equal(row(ref2).fields[MK.status], 'Paid'); assert.equal(tbl(LINEUP).length, 2); assert.equal(tbl(LINEUP)[1].fields[L.day], 'Sat 23 Jan');
});

await t('neither the browser nor the webhook confirmed it: the background job finds the payment', async function () {
  var r = await form(good({ stallName: 'Third Stall', days: 'Sun 24 Jan' })), ref3 = r.body.id;
  approve(ref3); await S.syncStalls(function () { return true; });
  var o = (await post({ action: 'order', ref: ref3, t: S.payToken(ref3) })).body;
  payFor(o.orderId, 'authorized', 150000);
  var d = await S.syncStalls(function () { return true; });
  assert.equal(d.paid, 1); assert.equal(row(ref3).fields[MK.status], 'Paid'); assert.equal(tbl(LINEUP).length, 3);
});

await t('paid twice (two tabs): listed once, and the admins are told to refund the second', async function () {
  var r = await form(good({ stallName: 'Twice Stall' })), ref4 = r.body.id;
  approve(ref4); await S.syncStalls(function () { return true; });
  var a = (await post({ action: 'order', ref: ref4, t: S.payToken(ref4) })).body, b = (await post({ action: 'order', ref: ref4, t: S.payToken(ref4) })).body;
  assert.equal((await post(signed(a.orderId, payFor(a.orderId, 'captured', 300000)))).status, 200);
  var before = tbl(LINEUP).length;
  assert.equal((await post(signed(b.orderId, payFor(b.orderId, 'captured', 300000)))).status, 200);
  assert.equal(tbl(LINEUP).length, before, 'not listed twice');
  var alerts = [...mem.keys()].filter(function (k) { return k.indexOf('alert') === 0; }).map(function (k) { return JSON.parse(mem.get(k)); });
  assert.ok(alerts.some(function (x) { return /paid twice/.test(x.subject); }), 'admins told');
});

await t('Approved-Free: no pay link or fee; listed on The Festival page by the background job, once; one email; the pay page says free', async function () {
  var r = await form(good({ stallName: 'Free Lamps', email: 'free@example.com' })); assert.equal(r.status, 200);
  var fref = r.body.id, x = row(fref); x.fields[MK.status] = 'Approved-Free'; addPhotos(x);
  var n = mails.length, before = tbl(LINEUP).length;
  var d = await S.syncStalls(function () { return true; });
  assert.equal(d.free, 1); assert.equal(tbl(LINEUP).length, before + 1);
  var li = tbl(LINEUP)[tbl(LINEUP).length - 1].fields;
  assert.equal(li[L.name], 'Free Lamps'); assert.equal(li[L.status], 'Live'); assert.equal(li[L.type], 'Stall');
  assert.equal(row(fref).fields[MK.status], 'Approved-Free', 'the Status stays'); assert.equal(row(fref).fields[C.payId], undefined); assert.equal(row(fref).fields[C.sent], undefined, 'no pay link');
  var sent = mails.slice(n); assert.equal(sent.length, 1); assert.equal(sent[0].to, 'free@example.com'); assert.match(sent[0].text, /it's free/); assert.doesNotMatch(sent[0].text, /stall\.html/);
  await S.syncStalls(function () { return true; });
  assert.equal(tbl(LINEUP).length, before + 1, 'listed once'); assert.equal(mails.length, n + 1, 'emailed once');
  var g = await get(fref, S.payToken(fref)); assert.equal(g.body.stage, 'free');
  assert.equal((await post({ action: 'order', ref: fref, t: S.payToken(fref) })).status, 409, 'nothing to pay');
});

console.log('\n' + ok + ' checks passed');
