/* Runs the payment functions locally with a pretend Razorpay and an in-memory store.
   No network, no real keys. Run: npm test */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

import TICKETS_CFG from '../../site/tickets-config.js';

/* in-memory stand-in for Netlify Blobs */
var mem = new Map(), slowLocks = false;   /* slowLocks: slow reads, so two calls overlap like on a real network */
/* meal passes and founder beds are off sale (addonsOnSale); on here, so their checks keep running */
TICKETS_CFG.addonsOnSale = true;
globalThis.__MBC_LOCK_WAIT = 5;   /* the order lock waits 0.5 s on Netlify; no need here */
globalThis.__MBC_STORE = {
  get: async function (k) { var v = mem.has(k) ? JSON.parse(mem.get(k)) : null;
    if (slowLocks) await new Promise(function (ok) { setTimeout(ok, 20); });   /* the answer was read before the wait, so it can be out of date */
    return v; },
  setJSON: async function (k, v) { mem.set(k, JSON.stringify(v)); },
  delete: async function (k) { mem.delete(k); },
  list: async function (o) { return { blobs: [...mem.keys()].filter(function (k) { return k.indexOf(o.prefix) === 0; }).map(function (k) { return { key: k }; }) }; }
};
globalThis.__MBC_RATE = false;   /* rate limits have their own test (races.test.mjs) */
/* pretend Airtable: tables of rows, upserted on the merge fields */
var at = {}, atDown = false, atCalls = 0;
async function airtable(url, opt) {
  atCalls++;
  assert.equal(opt.method, 'PATCH'); assert.equal(opt.headers.Authorization, 'Bearer pat_FAKE');
  if (atDown) return new Response('{"error":"SERVER_ERROR"}', { status: 503 });
  var table = url.split('/').pop(), b = JSON.parse(opt.body), rows = at[table] = at[table] || [];
  assert.ok(b.records.length <= 10); assert.equal(b.typecast, true);
  return new Response(JSON.stringify({ records: b.records.map(function (r) {
    var hit = rows.find(function (x) { return b.performUpsert.fieldsToMergeOn.every(function (f) { return x.fields[f] === r.fields[f]; }); });
    if (hit) Object.assign(hit.fields, r.fields); else rows.push(hit = { id: 'rec' + table.slice(3, 6) + rows.length, fields: r.fields });
    return hit;
  }) }), { status: 200 });
}
/* pretend Razorpay: Orders API, and payment lookups. A payment the tests haven't set up
   is "captured" on the order the browser named (see call() below). */
var made = [], pays = {};
globalThis.__MBC_PAY_WAIT = 1;
globalThis.fetch = async function (url, opt) {
  if (url.indexOf('https://api.airtable.com/v0/appluoInSWbZ7x3uS/') === 0) return airtable(url, opt);
  if (url.indexOf('https://api.razorpay.com/v1/payments/') === 0) {
    var pid = decodeURIComponent(url.split('/').pop()), py = pays[pid];
    if (!py) return new Response('{"error":{"description":"not found"}}', { status: 400 });
    if (py.after) { py.looks = (py.looks || 0) + 1; if (py.looks > py.after) py.status = 'captured'; }
    return new Response(JSON.stringify({ id: pid, order_id: py.order_id, status: py.status, amount: py.amount, fee: py.fee, currency: py.currency }), { status: 200 });
  }
  assert.equal(url, 'https://api.razorpay.com/v1/orders');
  var b = JSON.parse(opt.body); made.push(b);
  return new Response(JSON.stringify({ id: 'order_T' + made.length, amount: b.amount, currency: 'INR', receipt: b.receipt }), { status: 200 });
};
process.env.RAZORPAY_KEY_ID = 'rzp_test_FAKE';
process.env.RAZORPAY_KEY_SECRET = 'test_secret';
process.env.RAZORPAY_WEBHOOK_SECRET = 'hook_secret';
process.env.AIRTABLE_TOKEN = 'pat_FAKE';
/* coupon codes as copied from the Airtable table "Coupons" (lib/coupons.mjs; its own test is coupons.test.mjs).
   Saved "in the future" so the copy isn't refreshed from Airtable here. */
mem.set('config/coupons', JSON.stringify({ at: 9e15, codes: { SCHOOL33: { pct: 33, label: 'Schools · 33% off', limit: 0 },
  FREE: { pct: 100, label: '', limit: 0 }, ONCE: { pct: 100, label: 'One free pass', limit: 1 }, HOST3: { pct: 100, label: 'Residency Hosts', limit: 3 } } }));

/* the Studio Experiments as copied from Airtable's Live residencies (rows recLIVE1–5) */
mem.set('config/residencies', JSON.stringify({ at: Date.now(), list: TICKETS_CFG.experiments.map(function (e, i) { return { n: i + 1, rec: 'recLIVE' + (i + 1), name: e.name, theme: e.theme, cap: e.cap, live: true, status: 'Live', slot: e.slot, show: {} }; }), photos: {} }));
var createOrder = (await import('../functions/create-order.mjs')).default;
var verify = (await import('../functions/verify-payment.mjs')).default;
var hook = (await import('../functions/razorpay-webhook.mjs')).default;
var coupon = (await import('../functions/check-coupon.mjs')).default;
var { price, personValues } = await import('../lib/core.mjs');
var { findCoupon } = await import('../lib/coupons.mjs');
var AFTER_EARLY = new Date('2027-01-01T09:00:00+05:30').getTime(), DURING_EARLY = new Date('2026-12-20T09:00:00+05:30').getTime();
/* runs f as if it were `when` (early bird or not) */
async function atTime(when, f) { var was = globalThis.__MBC_NOW; globalThis.__MBC_NOW = when; try { return await f(); } finally { globalThis.__MBC_NOW = was; } }
var { sold: soldNow } = await import('../lib/store.mjs');

var post = function (body, headers) { return new Request('http://x/', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, headers || {}), body: typeof body === 'string' ? body : JSON.stringify(body) }); };
var call = async function (fn, body, headers) {
  if (body && body.razorpay_payment_id && !pays[body.razorpay_payment_id]) pays[body.razorpay_payment_id] = { order_id: body.razorpay_order_id, status: 'captured' }; var r = await fn(post(body, headers)); return { status: r.status, body: await r.json() }; };
var sign = function (s, t) { return crypto.createHmac('sha256', s).update(t).digest('hex'); };

var buyer = { name: 'Meera Iyer', email: 'meera@example.com', phone: '+91 9820011223', pincode: '403507', city: 'North Goa', district: 'North Goa', state: 'Goa', country: 'India' };
var order = {
  buyer: buyer,
  residents: [
    { name: 'Asha Rao', dob: '1991-08-14', email: 'asha@example.com', phone: '+91 9820011224', experiment: 1, experiment2: 2, meal: true, stay: false },
    { name: 'Dev Rao', dob: '1988-02-02', email: 'dev@example.com', phone: '+91 9820044556', experiment: 3, experiment2: 4, meal: true, stay: false }
  ],
  children: [{ name: 'Kabir Rao', dob: '2017-05-20', meal: true, stay: false }],
  dayPasses: [{ day: 'sat', name: 'Ravi Shah', email: 'ravi@example.com', phone: '+91 9820099887' }],
  coupon: '', updates: true,
  /* the browser's own totals are ignored */
  items: { resident: 99 }, total: 1
};
var ok = 0, t = function (name, f) { return f().then(function () { ok++; console.log('ok  ' + name); }); };
var early = Date.now() < new Date('2026-12-31T23:59:59+05:30').getTime();
var R = early ? 29500 : 39530;   /* ₹25,000 and ₹33,500, plus 18% GST */

await t('prices the order on the server, ignoring browser totals', async function () {
  var r = await call(createOrder, order);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  var want = 2 * R + 3 * 4200 + 300;   /* no founder beds: the order has a child */
  var bed = await call(createOrder, Object.assign({}, order, { residents: [order.residents[0], Object.assign({}, order.residents[1], { stay: true })] }));
  assert.equal(bed.status, 422); assert.match(bed.body.message, /Founder beds aren't available for orders with anyone under 18/);
  assert.equal(r.body.total, want);
  assert.equal(made[0].amount, want * 100);
  assert.match(r.body.ref, /^MBC-[A-Z2-9]{5}$/);
  assert.equal(r.body.keyId, 'rzp_test_FAKE');
});

await t('a faked signature is refused', async function () {
  var r = await call(verify, { razorpay_order_id: 'order_T1', razorpay_payment_id: 'pay_1', razorpay_signature: 'nope' });
  assert.equal(r.status, 400); assert.equal(mem.has('paid/order_T1'), false);
});

await t('a real signature marks it paid and returns the summary', async function () {
  var r = await call(verify, { razorpay_order_id: 'order_T1', razorpay_payment_id: 'pay_1', razorpay_signature: sign('test_secret', 'order_T1|pay_1') });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.ok, true);
  assert.equal(r.body.summary.buyer.email, 'meera@example.com');
  assert.equal(r.body.summary.residents[1].experiment, 'Experiment 03 · Clay + fire');
  assert.equal(r.body.summary.residents[1].experiment2, 'Experiment 04 · Kinetic machines');
  assert.equal(r.body.summary.test, true);
  assert.equal('dob' in r.body.summary.residents[0], false);
  var sold = await soldNow();
  assert.equal(sold.beds, 0); assert.equal(sold.exp[3], 1); assert.equal(sold.exp[0], 1); assert.equal(sold.exp[1], 1); assert.equal(sold.exp[2], 1); assert.equal(sold.residents, 2);
});

await t('the paid order lands in Airtable: order, residents, child, day pass', async function () {
  var o = at.tblf9FMuBJCEz8GBc, rs = at.tblWU1a68c8wWp82Q, ch = at.tblytutbQKIa8qDcb, dp = at.tblHQ4dRMJ5HI8J2Q;
  assert.equal(o.length, 1); assert.equal(rs.length, 2); assert.equal(ch.length, 1); assert.equal(dp.length, 1);
  var f = o[0].fields;
  assert.equal(f.fldzJRCJLBX2WI4N0, 'Meera Iyer'); assert.equal(f.fldGshaBrhYxgJpZ2, 'Paid'); assert.equal(f.flddt6JAhLG0nw22d, 'Goa');
  assert.equal(f.fldsU5LtPXEYZlezk, 2 * R + 3 * 4200 + 300); assert.equal(f.fldRK4148mnkQ76yW, true);
  assert.equal(f.fldu244hIKH73l82c, 'pay_1'); assert.match(f.fldyhVLCtuZ8pwmJA, /Asha Rao, Dev Rao/);
  assert.deepEqual(rs[1].fields.fld0TYNCi3z9plL9L, ['recLIVE3']);   /* Morning residency: linked to Live residencies row No. 3 */
  assert.deepEqual(rs[1].fields.fldpCOrL2nbA5aUAa, ['recLIVE4']);   /* Afternoon residency: No. 4 */
  assert.equal(rs[1].fields.fldJztWnMhirVRWyD, 'Two Studio Experiments');   /* Pass type */
  assert.equal(rs[1].fields.fldeskWHt5kRcRh3J, '1988-02-02');
  assert.deepEqual(rs[0].fields.flddo1y0veAXumLG9, [o[0].id]);
  assert.equal(dp[0].fields.fldfVVq174T4Fze0J, 'Saturday 23 Jan');
  assert.equal(JSON.parse(mem.get('paid/order_T1')).airtable.done, true);
});

await t('the webhook for the same payment changes nothing', async function () {
  var n = atCalls;
  var body = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_1', order_id: 'order_T1' } } } });
  var r = await call(hook, body, { 'x-razorpay-signature': sign('hook_secret', body) });
  assert.equal(r.status, 200); assert.equal((await soldNow()).beds, 0);
  assert.equal(atCalls, n);   /* already in Airtable, not written again */
});

await t('if Airtable is down the payment still goes through, and the webhook retries', async function () {
  var c = await call(createOrder, { buyer: buyer, residents: [], children: [], dayPasses: [{ day: 'sun', name: 'Ira Sen', email: 'ira@example.com', phone: '+91 9810000001' }] });
  atDown = true;
  var v = await call(verify, { razorpay_order_id: c.body.orderId, razorpay_payment_id: 'pay_9', razorpay_signature: sign('test_secret', c.body.orderId + '|pay_9') });
  atDown = false;
  assert.equal(v.status, 200); assert.equal(v.body.ok, true);
  assert.equal(JSON.parse(mem.get('paid/' + c.body.orderId)).airtable.done, false);
  var body = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_9', order_id: c.body.orderId } } } });
  await call(hook, body, { 'x-razorpay-signature': sign('hook_secret', body) });
  assert.equal(JSON.parse(mem.get('paid/' + c.body.orderId)).airtable.done, true);
  assert.equal(at.tblf9FMuBJCEz8GBc.length, 2);
  assert.equal(at.tblHQ4dRMJ5HI8J2Q.filter(function (r) { return r.fields.fldA9PAxRz7u5a4Lj === 'ira@example.com'; }).length, 1);
});

await t('a webhook with a bad signature is refused', async function () {
  var r = await call(hook, '{"event":"order.paid"}', { 'x-razorpay-signature': 'x' });
  assert.equal(r.status, 400);
});

await t('someone who already has a pass can\'t buy another', async function () {
  var r = await call(createOrder, { buyer: buyer, residents: [], children: [], dayPasses: [{ day: 'sun', name: 'Asha Again', email: 'ASHA@example.com', phone: '+91 9811111111' }] });
  assert.equal(r.status, 409); assert.match(r.body.message, /already has an MBC 2027 pass/);
});

await t('the webhook alone can confirm a payment (tab closed)', async function () {
  var r = await call(createOrder, { buyer: buyer, residents: [], children: [], dayPasses: [{ day: 'both', name: 'Neha Das', email: 'neha@example.com', phone: '+91 9822222222' }] });
  assert.equal(r.status, 200);
  var body = JSON.stringify({ event: 'order.paid', payload: { order: { entity: { id: r.body.orderId } }, payment: { entity: { id: 'pay_2', order_id: r.body.orderId } } } });
  var h = await call(hook, body, { 'x-razorpay-signature': sign('hook_secret', body) });
  assert.equal(h.body.ok, true); assert.equal((await soldNow()).both, 1);
});

await t('rules: under-13 resident, child without an adult, shared email', async function () {
  var r = await call(createOrder, { buyer: buyer, residents: [{ name: 'Tiny', dob: '2016-01-01', email: 't@example.com', phone: '+91 9833333333', experiment: 1, experiment2: 2 }], children: [{ name: 'Kid', dob: '2019-01-01' }] });
  assert.equal(r.status, 422);
  assert.ok(r.body.errors.some(function (e) { return /under 13/.test(e); }));
  assert.ok(r.body.errors.some(function (e) { return /adult resident/.test(e); }));
  var s = await call(createOrder, { buyer: buyer, residents: [], dayPasses: [{ day: 'sat', name: 'A One', email: 'same@example.com', phone: '+91 9844444441' }, { day: 'sun', name: 'B Two', email: 'same@example.com', phone: '+91 9844444442' }] });
  assert.equal(s.status, 422); assert.match(s.body.message, /more than one pass/);
});

await t('rules: 13–17 only with an adult, and only in Studio Experiments open to 13–17', async function () {
  var { TICKETS } = await import('../lib/core.mjs');
  await price({ buyer: buyer, residents: [] });   /* loads the residencies */
  var teen = { name: 'Tara Rao', dob: '2010-06-01', email: 'tara@example.com', phone: '+91 9866666661', experiment: 1, experiment2: 2 };
  var adult = { name: 'Asha Rao', dob: '1991-08-14', email: 'asha2@example.com', phone: '+91 9866666662', experiment: 1, experiment2: 2 };
  var p = price({ buyer: buyer, residents: [teen] });
  assert.ok(p.errors.some(function (e) { return /13–17 need an adult resident/.test(e); }), 'a 16-year-old alone is refused');
  assert.ok(p.errors.some(function (e) { return /under 18.*morning Studio Experiment is for ages 18 and up/.test(e); }), 'not in an 18+ residency');
  TICKETS.experiments[0].teens = true; TICKETS.experiments[1].teens = true;
  try {
    p = price({ buyer: buyer, residents: [teen, adult] });
    assert.equal(p.errors, undefined, 'with an adult, in residencies open to 13–17: fine ' + p.errors);
    assert.equal(p.residents[0].adult, false); assert.equal(p.residents[1].adult, true);
  } finally { TICKETS.experiments[0].teens = false; TICKETS.experiments[1].teens = false; }
  p = price({ buyer: buyer, residents: [adult] });
  assert.equal(p.errors, undefined, 'an adult can join any residency');
});

await t('off sale, meal passes and founder beds are refused; the same order without them goes through', async function () {
  var one = { name: 'Old Page', dob: '1990-01-01', email: 'old@example.com', phone: '+91 9855555556', experiment: 1, experiment2: 2 };
  var ask = function (x) { return price({ buyer: buyer, residents: [Object.assign({}, one, x)] }); };
  TICKETS_CFG.addonsOnSale = false;
  try {
    [{ meal: true }, { stay: true }].forEach(function (x) { assert.deepEqual(ask(x).errors, ['Meal passes and founder beds aren\'t on sale any more. Reload this page and try again.']); });
    assert.equal(ask({}).errors, undefined);
  } finally { TICKETS_CFG.addonsOnSale = true; }
});

await t('full Studio Experiments and beds are not oversold', async function () {
  var p = price({ buyer: buyer, residents: [{ name: 'Late Comer', dob: '1990-01-01', email: 'l@example.com', phone: '+91 9855555555', experiment: 3, experiment2: 2, stay: true }] }, { exp: [0, 0, 8, 0, 0], beds: 20 });
  assert.ok(p.errors.some(function (e) { return /is full/.test(e); }));
  assert.ok(p.errors.some(function (e) { return /beds are all taken/.test(e); }));
});

var cee = { name: 'Cee Pon', dob: '1990-01-01', email: 'c@example.com', phone: '+91 9866666666', experiment: 1, experiment2: 2, meal: true, stay: true };
var sat = { day: 'sat', name: 'Day Guest', email: 'dg@example.com', phone: '+91 9866666667' };
var FULL = TICKETS_CFG.resident.full, SAT = TICKETS_CFG.festival.filter(function (f) { return f.id === 'sat'; })[0].price;
var MEAL = TICKETS_CFG.addons[0].price, BED = TICKETS_CFG.addons[1].price;

await t('a coupon comes off the Resident Passes only: not day passes, meals or beds', async function () {
  var cp = await findCoupon('school33');
  var p = price({ buyer: buyer, residents: [cee], dayPasses: [sat] }, {}, AFTER_EARLY, cp);
  assert.equal(p.discount, Math.round(FULL * 0.33));
  assert.equal(p.total, FULL + MEAL + BED + SAT - Math.round(FULL * 0.33));
  assert.deepEqual(p.coupon, { code: 'SCHOOL33', pct: 33, label: 'Schools · 33% off', limit: 0, on: 'residents' });
  /* only day passes: nothing comes off */
  p = price({ buyer: buyer, residents: [], dayPasses: [sat] }, {}, AFTER_EARLY, cp);
  assert.equal(p.discount, 0); assert.equal(p.coupon, null); assert.equal(p.total, SAT);
});

await t('coupons don\'t work during early bird; checked on the server, one code at a time', async function () {
  var cp = await findCoupon('SCHOOL33');
  var p = price({ buyer: buyer, residents: [cee] }, {}, DURING_EARLY, cp);
  assert.equal(p.discount, 0); assert.equal(p.coupon, null);
  var r = await atTime(DURING_EARLY, function () { return call(coupon, { code: 'SCHOOL33' }); });
  assert.equal(r.body.ok, false); assert.match(r.body.message, /early bird/);
  r = await atTime(AFTER_EARLY, function () { return call(coupon, { code: ' school33 ' }); });
  assert.equal(r.body.ok, true); assert.equal(r.body.pct, 33); assert.equal(r.body.label, 'Schools · 33% off');
  assert.equal((await atTime(AFTER_EARLY, function () { return call(coupon, { code: 'GUESS' }); })).body.ok, false);
  assert.equal(await findCoupon('SCHOOL33,FREE'), null, 'one code, not a list');
});

await t('a 100% coupon confirms without Razorpay; a shared code works again and again', async function () {
  var n = made.length;
  for (var i = 0; i < 2; i++) {
    var r = await atTime(AFTER_EARLY, function () { return call(createOrder, { buyer: buyer, residents: [Object.assign({}, cee, { name: 'Free Res ' + i, email: 'free' + i + '@example.com', phone: '+91 987777777' + i, meal: false, stay: false })], coupon: 'FREE' }); });
    assert.equal(r.status, 200); assert.equal(r.body.free, true);
  }
  assert.equal(made.length, n);
  assert.equal((await soldNow()) && [...mem.keys()].filter(function (k) { return k.indexOf('coupon-use/FREE/') === 0; }).length, 2, 'both uses recorded (for "Times used")');
});

await t('a code with Use limit 1 works for one paid order, then says it has been used', async function () {
  var one = Object.assign({}, cee, { name: 'Only Once', email: 'once@example.com', phone: '+91 9866600001', meal: false, stay: false });
  var r = await atTime(AFTER_EARLY, function () { return call(createOrder, { buyer: buyer, residents: [one], coupon: 'ONCE' }); });
  assert.equal(r.status, 200); assert.equal(r.body.free, true);
  var again = Object.assign({}, one, { name: 'Twice', email: 'twice@example.com', phone: '+91 9866600002' });
  r = await atTime(AFTER_EARLY, function () { return call(createOrder, { buyer: buyer, residents: [again], coupon: 'once' }); });
  assert.equal(r.status, 409); assert.match(r.body.message, /already been used/);
  assert.equal((await atTime(AFTER_EARLY, function () { return call(coupon, { code: 'ONCE' }); })).body.ok, false);
});

await t('a Use limit counts people: an order with more Resident Passes than are left is turned down', async function () {
  function who(n, from) { return Array.from({ length: n }, function (_, i) { return Object.assign({}, cee, { name: 'Host Guest ' + (from + i), email: 'hg' + (from + i) + '@example.com', phone: '+91 986661000' + (from + i), meal: false, stay: false }); }); }
  function buy(n, from) { return atTime(AFTER_EARLY, function () { return call(createOrder, { buyer: buyer, residents: who(n, from), coupon: 'HOST3' }); }); }
  var r = await buy(4, 1);
  assert.equal(r.status, 409); assert.match(r.body.message, /HOST3 can cover 3 more people, and this order has 4 Resident Passes/);
  r = await buy(2, 1); assert.equal(r.status, 200, r.body.message);
  assert.equal((await atTime(AFTER_EARLY, function () { return call(coupon, { code: 'HOST3' }); })).body.left, 1, 'one order used two of three');
  r = await buy(2, 3); assert.equal(r.status, 409); assert.match(r.body.message, /can cover 1 more person, and this order has 2/);
  r = await buy(1, 3); assert.equal(r.status, 200, r.body.message);
  r = await buy(1, 4); assert.equal(r.status, 409); assert.match(r.body.message, /used as many times/);
});

await t('two orders paid at once for the last use of a code: the extra one is flagged Needs check', async function () {
  var { finalize } = await import('../lib/store.mjs');
  var cp = { code: 'RACE1', pct: 10, label: 'Race', limit: 1, on: 'residents' };
  for (var i = 1; i <= 2; i++) {
    mem.set('pending/order_RACE' + i, JSON.stringify({ ref: 'MBC-RACE' + i, status: 'created', buyer: buyer, residents: [], children: [], dayPasses: [], lines: [], subtotal: 0, discount: 0, total: 0, coupon: cp, use: { beds: 0, meals: 0, exp: [], sat: 0, sun: 0, both: 0, residents: 0 } }));
  }
  var a = await finalize('order_RACE1', 'pay_R1', 'test'), b = await finalize('order_RACE2', 'pay_R2', 'test');
  assert.ok(!(a.record.flags || []).length);
  assert.ok(b.record.flags.some(function (f) { return /Coupon RACE1 can cover 1 person, and this order brings it to 2/.test(f); }));
});

await t('refunds: a coupon\'s discount is shared by the Resident Passes it came off', async function () {
  var rec = { residents: [{ pass: 'P1', name: 'A', adult: true }], children: [], dayPasses: [{ pass: 'P2', name: 'B', day: 'sat' }],
    lines: [{ label: TICKETS_CFG.resident.label, qty: 1, each: FULL }, { label: 'Festival · ' + TICKETS_CFG.festival.filter(function (f) { return f.id === 'sat'; })[0].label, qty: 1, each: SAT }],
    discount: 1000, total: FULL + SAT - 1000, coupon: { code: 'X', pct: 10, label: 'X', on: 'residents' } };
  var v = personValues(rec);
  assert.equal(v[0].value, FULL - 1000); assert.equal(v[1].value, SAT);
  /* an older order (coupon on all passes) keeps its old split */
  delete rec.coupon.on; v = personValues(rec);
  assert.ok(v[1].value < SAT);
});

await t('no keys in Netlify means a polite "not set up yet"', async function () {
  var id = process.env.RAZORPAY_KEY_ID; delete process.env.RAZORPAY_KEY_ID;
  var r = await call(createOrder, order); process.env.RAZORPAY_KEY_ID = id;
  assert.equal(r.status, 503);
});

await t('the browser and the webhook arriving together confirm the order once', async function () {
  var before = await soldNow(), c = await call(createOrder, { buyer: buyer, residents: [], children: [], dayPasses: [{ day: 'sat', name: 'Twin Call', email: 'twin@example.com', phone: '+91 9811122233' }] });
  var body = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_T', order_id: c.body.orderId } } } });
  slowLocks = true;
  var both = await Promise.all([
    call(verify, { razorpay_order_id: c.body.orderId, razorpay_payment_id: 'pay_T', razorpay_signature: sign('test_secret', c.body.orderId + '|pay_T') }),
    call(hook, body, { 'x-razorpay-signature': sign('hook_secret', body) })
  ]);
  slowLocks = false;
  /* one of them does the work; the other is told it's busy (browser: 202, try again; webhook: 503, Razorpay retries) */
  assert.ok((both[0].status === 200 && both[0].body.ok) || (both[0].status === 202 && both[0].body.busy), JSON.stringify(both[0]));
  assert.ok(both[1].status === 200 || (both[1].status === 503 && both[1].body.busy), JSON.stringify(both[1]));
  assert.ok(both[0].status === 200 || both[1].status === 200);
  var again = await call(verify, { razorpay_order_id: c.body.orderId, razorpay_payment_id: 'pay_T', razorpay_signature: sign('test_secret', c.body.orderId + '|pay_T') });
  assert.equal(again.status, 200);   /* the browser's retry gets the confirmation */
  assert.equal((await soldNow()).sat, before.sat + 1);
  var passes = [...mem.keys()].filter(function (k) { return k.indexOf('pass/') === 0 && JSON.parse(mem.get(k)).orderId === c.body.orderId; });
  assert.equal(passes.length, 1);
  var rec = JSON.parse(mem.get('paid/' + c.body.orderId));
  assert.equal(rec.complete, true); assert.equal(mem.has('lock/' + c.body.orderId), false); assert.equal(mem.has('pending/' + c.body.orderId), false);
});

await t('if Airtable is still down, the webhook asks Razorpay to retry', async function () {
  var c = await call(createOrder, { buyer: buyer, residents: [], children: [], dayPasses: [{ day: 'sun', name: 'Rhea Down', email: 'rhea@example.com', phone: '+91 9811133344' }] });
  var body = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_D', order_id: c.body.orderId } } } });
  atDown = true;
  var h = await call(hook, body, { 'x-razorpay-signature': sign('hook_secret', body) });
  atDown = false;
  assert.equal(h.status, 503);
  var again = await call(hook, body, { 'x-razorpay-signature': sign('hook_secret', body) });
  assert.equal(again.status, 200); assert.equal(JSON.parse(mem.get('paid/' + c.body.orderId)).airtable.done, true);
  var unknown = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_X', order_id: 'order_SHOPIFY' } } } });
  assert.equal((await call(hook, unknown, { 'x-razorpay-signature': sign('hook_secret', unknown) })).status, 200);
});

await t('two people paying for the last bed: the second order is flagged "Needs check"', async function () {
  var c = await call(createOrder, { buyer: buyer, residents: [{ name: 'Last Bed', dob: '1990-01-01', email: 'lastbed@example.com', phone: '+91 9811144455', experiment: 1, experiment2: 2, stay: true }], children: [] });
  assert.equal(c.status, 200, JSON.stringify(c.body));
  var saved = mem.get('sold'), now = await soldNow();
  mem.set('sold', JSON.stringify({ beds: 20 - now.beds }));   /* someone else paid for the last bed first */
  var v = await call(verify, { razorpay_order_id: c.body.orderId, razorpay_payment_id: 'pay_B', razorpay_signature: sign('test_secret', c.body.orderId + '|pay_B') });
  assert.equal(v.body.ok, true);
  var rec = JSON.parse(mem.get('paid/' + c.body.orderId));
  assert.match(rec.flags.join(' '), /beds oversold/);
  var row = at.tblf9FMuBJCEz8GBc.find(function (r) { return r.fields.fld6jDWhPfyD2ipFg === rec.ref; });
  assert.equal(row.fields.fldGshaBrhYxgJpZ2, 'Needs check');
  if (saved) mem.set('sold', saved); else mem.delete('sold');
});

await t('tickets wait until Razorpay has actually collected the money', async function () {
  var mk = function (name, email, phone) { return call(createOrder, { buyer: buyer, residents: [], children: [], dayPasses: [{ day: 'sat', name: name, email: email, phone: phone }] }); };
  var sig = function (o, p) { return { razorpay_order_id: o, razorpay_payment_id: p, razorpay_signature: sign('test_secret', o + '|' + p) }; };
  /* collected a moment after the bank approved it: confirmed on the same request */
  var a = await mk('Quick Pay', 'quick@example.com', '+91 9811155566');
  pays.pay_Q = { order_id: a.body.orderId, status: 'authorized', after: 2 };
  var qa = await call(verify, sig(a.body.orderId, 'pay_Q'));
  assert.equal(qa.status, 200); assert.equal(qa.body.ok, true);
  /* approved late, only held: no ticket yet */
  var b = await mk('Slow Bank', 'slow@example.com', '+91 9811166677');
  pays.pay_H = { order_id: b.body.orderId, status: 'authorized' };
  var h = await call(verify, sig(b.body.orderId, 'pay_H'));
  assert.equal(h.status, 202); assert.equal(h.body.waiting, true);
  assert.equal(mem.has('paid/' + b.body.orderId), false);
  /* the team collects it in Razorpay: the webhook issues the tickets */
  pays.pay_H.status = 'captured';
  var body = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_H', order_id: b.body.orderId } } } });
  await call(hook, body, { 'x-razorpay-signature': sign('hook_secret', body) });
  assert.equal(JSON.parse(mem.get('paid/' + b.body.orderId)).complete, true);
  /* failed, or a payment from another order: refused */
  var c = await mk('Fail Pay', 'fail@example.com', '+91 9811177788');
  pays.pay_F = { order_id: c.body.orderId, status: 'failed' };
  assert.equal((await call(verify, sig(c.body.orderId, 'pay_F'))).status, 402);
  pays.pay_W = { order_id: 'order_OTHER', status: 'captured' };
  assert.equal((await call(verify, sig(c.body.orderId, 'pay_W'))).status, 400);
  assert.equal(mem.has('paid/' + c.body.orderId), false);
});
await t('Razorpay convenience fee: the buyer may pay the fee on top of the total', async function () {
  var { paysFor, feeOnTop } = await import('../lib/core.mjs');
  assert.equal(paysFor({ amount: 250000, currency: 'INR' }, 2500), true);
  assert.equal(paysFor({ amount: 255900, fee: 5900, currency: 'INR' }, 2500), true);
  assert.equal(paysFor({ amount: 255900, fee: 5000, currency: 'INR' }, 2500), false);
  assert.equal(paysFor({ amount: 255900, currency: 'INR' }, 2500), false);
  assert.equal(paysFor({ amount: 250000, currency: 'USD' }, 2500), false);
  assert.equal(feeOnTop({ amount: 255900 }, 2500), 59);
  var sig = function (o, p) { return { razorpay_order_id: o, razorpay_payment_id: p, razorpay_signature: sign('test_secret', o + '|' + p) }; };
  /* paid the total plus Razorpay's fee: tickets issued, the fee noted */
  var a = await call(createOrder, { buyer: buyer, residents: [], children: [], dayPasses: [{ day: 'sat', name: 'Fee Pay', email: 'feepay@example.com', phone: '+91 9811122200' }] });
  var want = Math.round(a.body.total * 100);
  pays.pay_FEE = { order_id: a.body.orderId, status: 'captured', amount: want + 2360, fee: 2360, currency: 'INR' };
  var v = await call(verify, sig(a.body.orderId, 'pay_FEE'));
  assert.equal(v.status, 200, JSON.stringify(v.body));
  var rec = JSON.parse(mem.get('paid/' + a.body.orderId));
  assert.equal(rec.convenienceFee, 23.6);
  assert.equal((rec.flags || []).some(function (f) { return /amount/i.test(f); }), false);
  /* paid something that isn't the total, nor the total plus the fee: flagged for a check */
  var b = await call(createOrder, { buyer: buyer, residents: [], children: [], dayPasses: [{ day: 'sat', name: 'Odd Pay', email: 'oddpay@example.com', phone: '+91 9811122211' }] });
  pays.pay_ODD = { order_id: b.body.orderId, status: 'captured', amount: Math.round(b.body.total * 100) + 9999, fee: 2360, currency: 'INR' };
  await call(verify, sig(b.body.orderId, 'pay_ODD'));
  var rb = mem.get('paid/' + b.body.orderId);
  assert.ok(!rb || (JSON.parse(rb).flags || []).length > 0, 'a wrong amount must not pass unflagged');
});

await t('if Razorpay is unreachable, the browser is told to try again', async function () {
  var c = await call(createOrder, { buyer: buyer, residents: [], children: [], dayPasses: [{ day: 'sun', name: 'No Line', email: 'noline@example.com', phone: '+91 9811188899' }] });
  /* pay_N isn't known to the pretend Razorpay, so the lookup fails (post() skips call()'s set-up) */
  var v = await verify(post({ razorpay_order_id: c.body.orderId, razorpay_payment_id: 'pay_N', razorpay_signature: sign('test_secret', c.body.orderId + '|pay_N') }));
  assert.equal(v.status, 503); assert.equal(mem.has('paid/' + c.body.orderId), false);
});

await t('Test-mode and Live-mode orders live in separate stores', async function () {
  var { storeName } = await import('../lib/store.mjs'), id = process.env.RAZORPAY_KEY_ID;
  process.env.RAZORPAY_KEY_ID = 'rzp_test_abc'; assert.equal(storeName(), 'mbc-orders');
  process.env.RAZORPAY_KEY_ID = 'rzp_live_abc'; assert.equal(storeName(), 'mbc-live');
  process.env.RAZORPAY_KEY_ID = id;
});

await t('one Studio Experiment: its own price, one seat, morning or afternoon; never two', async function () {
  var C = await import('../lib/core.mjs'), base = order.residents[0], alone = function (x) { return { buyer: buyer, residents: [].concat(x).map(function (y, i) { return Object.assign({}, base, { meal: false, email: 'one' + i + '@example.com', phone: '+91 98200220' + (10 + i), experiment: 0, experiment2: 0 }, y); }) }; };
  assert.deepEqual([TICKETS_CFG.resident.one.early, TICKETS_CFG.resident.one.full, TICKETS_CFG.resident.early, TICKETS_CFG.resident.full], [17700, 27730, 29500, 39530]);
  var am = price(alone({ studios: 1, experiment: 1 }), {}, DURING_EARLY), pm = price(alone({ studios: 1, experiment: '', experiment2: 2 }), {}, AFTER_EARLY);
  assert.equal(am.total, 17700); assert.equal(am.use.exp[0], 1); assert.equal(am.use.residents, 1); assert.equal(am.use.exp2[1], 0);
  assert.equal(pm.total, 27730); assert.equal(pm.use.exp[1], 1); assert.equal(pm.use.exp2[1], 1); assert.equal(pm.residents[0].experiment, 0);
  /* two studios at the price of one, however it's asked for */
  assert.match(price(alone({ studios: 1, experiment: 1, experiment2: 2 }), {}, DURING_EARLY).errors.join(' '), /pass for one Studio Experiment/);
  [undefined, 0, 2, '2', 'one', true, [2], null].forEach(function (v) {
    var o = price(alone({ studios: v, experiment: 1, experiment2: 2 }), {}, DURING_EARLY);
    if (v === true) assert.ok(o.errors); else assert.equal(o.total, 29500, String(v));
  });
  assert.ok(price(alone({ experiment: 1, experiment2: '' }), {}, DURING_EARLY).errors, 'two studios still needs both');
  /* decide later only while early bird is on */
  var l = price(alone({ studios: 1, experiment: 'later', experiment2: 'later' }), {}, DURING_EARLY);
  assert.equal(l.total, 17700); assert.deepEqual([l.residents[0].experiment, l.residents[0].experiment2], [0, 0]);
  assert.match(price(alone({ studios: 1, experiment: 'later', experiment2: 'later' }), {}, AFTER_EARLY).errors.join(' '), /needs a Studio Experiment/);
  assert.match(price(alone({ studios: 1, experiment: '', experiment2: '' }), {}, DURING_EARLY).errors.join(' '), /needs a Studio Experiment/);
  assert.ok(price(alone({ studios: 1, experiment: 2 }), {}, DURING_EARLY).errors, 'an afternoon one in the mornings');
  /* one order with both kinds: a line each, the coupon off both, and each person's value */
  var mix = price(alone([{ experiment: 1, experiment2: 2 }, { studios: 1, experiment: 3 }]), {}, AFTER_EARLY, { code: 'TEN', pct: 10, label: 'Ten' });
  assert.deepEqual(mix.lines.map(function (x) { return [x.label, x.qty, x.each]; }), [['Resident pass', 1, 39530], ['Resident pass · one Studio Experiment', 1, 27730]]);
  assert.equal(mix.discount, 6726); assert.equal(mix.total, 39530 + 27730 - 6726);
  var v = personValues(mix); assert.equal(v[0].value, 35577); assert.equal(v[1].value, 24957);
  var s = C.summary(Object.assign({ ref: 'X' }, am)).residents[0];
  assert.equal(s.studios, 1); assert.match(s.experiment, /Experiment 01/); assert.equal(s.experiment2, '');
});

await t('the home page event data (for Google event listings) has the prices in tickets-config.js', async function () {
  var fs = await import('node:fs'), { TICKETS } = await import('../lib/core.mjs');
  var html = fs.readFileSync(new URL('../../site/index.html', import.meta.url), 'utf8');
  var ev = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  var price = function (re) { var o = ev.offers.filter(function (x) { return re.test(x.name); }); assert.equal(o.length, 1, String(re)); return o[0]; };
  var fd = function (id) { return TICKETS.festival.filter(function (f) { return f.id === id; })[0].price; };
  assert.equal(fd('sat'), fd('sun'));
  assert.equal(+price(/day pass/).price, fd('sat')); assert.equal(+price(/both days/).price, fd('both'));
  assert.equal(+price(/^Resident pass, early bird/).price, TICKETS.resident.early); assert.equal(price(/^Resident pass, early bird/).validThrough, TICKETS.earlyBirdEnds);
  assert.equal(+price(/one Studio Experiment, early bird/).price, TICKETS.resident.one.early); assert.equal(price(/one Studio Experiment, early bird/).validThrough, TICKETS.earlyBirdEnds);
  assert.equal(+price(/one Studio Experiment \(/).price, TICKETS.resident.one.full);
  assert.equal(+price(/^Resident pass \(/).price, TICKETS.resident.full);
  ev.offers.forEach(function (o) { assert.equal(o.priceCurrency, 'INR'); });
});

console.log('\n' + ok + ' checks passed');
