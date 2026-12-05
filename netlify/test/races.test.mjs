/* Security and reliability checks: things happening at the same moment, cancellations
   and refunds, the 10-minute reconcile job, backups, rate limits and input checks.
   Pretend Razorpay, Airtable and email; a store that can be made slow (like the real
   network) so calls overlap. No network, no real keys. Run: npm test */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

var mem = new Map(), slow = 0;
function sleep(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }
function jitter() { return slow ? sleep(Math.random() * slow) : null; }
globalThis.__MBC_LOCK_WAIT = 5;
globalThis.__MBC_PAY_WAIT = 1;
globalThis.__MBC_RATE = false;
globalThis.__MBC_STORE = {
  get: async function (k) { var v = mem.has(k) ? JSON.parse(mem.get(k)) : null; await jitter(); return v; },   /* read first, answer later: can be out of date */
  setJSON: async function (k, v) { await jitter(); mem.set(k, JSON.stringify(v)); },
  delete: async function (k) { await jitter(); mem.delete(k); },
  list: async function (o) { var ks = [...mem.keys()].filter(function (k) { return k.indexOf(o.prefix) === 0; }); await jitter(); return { blobs: ks.map(function (k) { return { key: k }; }) }; }
};
var backupMem = new Map();
globalThis.__MBC_BACKUPS = {
  setJSON: async function (k, v) { backupMem.set(k, JSON.stringify(v)); },
  delete: async function (k) { backupMem.delete(k); },
  list: async function (o) { return { blobs: [...backupMem.keys()].filter(function (k) { return k.indexOf(o.prefix) === 0; }).map(function (k) { return { key: k }; }) }; }
};

/* pretend Airtable */
var at = {};
function airtable(url, opt) {
  var table = url.split('/').pop(), b = JSON.parse(opt.body), rows = at[table] = at[table] || [];
  return new Response(JSON.stringify({ records: b.records.map(function (r) {
    var hit = rows.find(function (x) { return b.performUpsert.fieldsToMergeOn.every(function (f) { return x.fields[f] === r.fields[f]; }); });
    if (hit) Object.assign(hit.fields, r.fields); else rows.push(hit = { id: 'rec' + table.slice(3, 6) + rows.length, fields: r.fields });
    return hit;
  }) }), { status: 200 });
}
/* pretend Razorpay: orders, payments (captured unless set otherwise), refunds */
var orders = {}, pays = {}, refunds = [], n = 0;
globalThis.fetch = async function (url, opt) {
  opt = opt || {};
  if (url.indexOf('https://api.airtable.com/') === 0) return airtable(url, opt);
  var m;
  if (url === 'https://api.razorpay.com/v1/orders') {
    var b = JSON.parse(opt.body), id = 'order_R' + (++n);
    orders[id] = b.amount;
    return new Response(JSON.stringify({ id: id, amount: b.amount, currency: 'INR' }), { status: 200 });
  }
  if ((m = /\/v1\/orders\/([^/]+)\/payments$/.exec(url))) {
    return new Response(JSON.stringify({ items: Object.values(pays).filter(function (p) { return p.order_id === decodeURIComponent(m[1]); }) }), { status: 200 });
  }
  if ((m = /\/v1\/payments\/([^/]+)\/refund$/.exec(url))) {
    var p = pays[decodeURIComponent(m[1])], amt = JSON.parse(opt.body).amount;
    if (!p || p.amount_refunded + amt > p.amount) return new Response('{"error":{"description":"The refund amount is more than what\'s left."}}', { status: 400 });
    p.amount_refunded += amt; var rf = { id: 'rfnd_' + refunds.length, amount: amt, payment_id: p.id }; refunds.push(rf);
    return new Response(JSON.stringify(rf), { status: 200 });
  }
  if ((m = /\/v1\/payments\/([^/]+)$/.exec(url))) {
    var py = pays[decodeURIComponent(m[1])];
    return py ? new Response(JSON.stringify(py), { status: 200 }) : new Response('{"error":{"description":"not found"}}', { status: 400 });
  }
  throw new Error('unexpected fetch ' + url);
};
var mails = [];
globalThis.__MBC_MAIL = async function (msg) { mails.push(msg); };
process.env.RAZORPAY_KEY_ID = 'rzp_test_FAKE'; process.env.RAZORPAY_KEY_SECRET = 'test_secret'; process.env.RAZORPAY_WEBHOOK_SECRET = 'hook';
process.env.AIRTABLE_TOKEN = 'pat_FAKE';
process.env.MBC_SECRET = 'test-secret-that-is-long-enough-0123456789';
process.env.MBC_TEAM = 'crew@makersasylum.com, boss@makersasylum.com';
process.env.MBC_ADMIN = 'boss@makersasylum.com';
process.env.URL = 'https://mbc.example';

var fn = async function (name) { return (await import('../functions/' + name + '.mjs')).default; };
var createOrder = await fn('create-order'), verify = await fn('verify-payment'), hook = await fn('razorpay-webhook'), sendCode = await fn('send-code'),
  verifyCode = await fn('verify-code'), me = await fn('me'), logout = await fn('logout'), scan = await fn('team-scan'), mark = await fn('team-mark'),
  cancel = await fn('team-cancel'), qrImage = await fn('qr-image'), coupon = await fn('check-coupon'), reconcile = await fn('reconcile'), backup = await fn('backup');
var P = await import('../lib/passes.mjs'), STORE = await import('../lib/store.mjs'), CORE = await import('../lib/core.mjs');

var cookie = '';
async function call(f, body, ck, headers) {
  var h = Object.assign({ 'Content-Type': 'application/json' }, headers || {}); if (ck) h.Cookie = ck;
  var r = await f(new Request('http://x/', { method: 'POST', headers: h, body: typeof body === 'string' ? body : JSON.stringify(body) }));
  var sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  return { status: r.status, body: await r.json().catch(function () { return {}; }) };
}
function sign(s, t) { return crypto.createHmac('sha256', s).update(t).digest('hex'); }
function payBody(orderId, pid) { return { razorpay_order_id: orderId, razorpay_payment_id: pid, razorpay_signature: sign('test_secret', orderId + '|' + pid) }; }
function hookCall(event, payload) { var body = JSON.stringify({ event: event, payload: payload }); return call(hook, body, null, { 'x-razorpay-signature': sign('hook', body) }); }
function captured(orderId, pid, extra) { pays[pid] = Object.assign({ id: pid, order_id: orderId, status: 'captured', amount: orders[orderId], currency: 'INR', fee: Math.round(orders[orderId] * 0.0236), amount_refunded: 0 }, extra || {}); return pays[pid]; }
var buyer = { name: 'Meera Iyer', email: 'meera@example.com', phone: '+91 9820011223', state: 'Goa' };
var u = 0;
function person(stay) { u++; return { name: 'Person ' + u, dob: '1990-01-01', email: 'p' + u + '@example.com', phone: '+91 98' + String(10000000 + u), experiment: 1 + (u % 5), stay: !!stay }; }
async function newOrder(o) { var r = await call(createOrder, Object.assign({ buyer: buyer, residents: [], children: [], dayPasses: [] }, o)); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; }
async function paidOrder(o) { var c = await newOrder(o); captured(c.orderId, 'pay_' + c.orderId); var v = await call(verify, payBody(c.orderId, 'pay_' + c.orderId)); assert.equal(v.status, 200, JSON.stringify(v.body)); return { c: c, rec: JSON.parse(mem.get('paid/' + c.orderId)) }; }
function passKeys(orderId) { return [...mem.keys()].filter(function (k) { return k.indexOf('pass/') === 0 && JSON.parse(mem.get(k)).orderId === orderId; }); }
async function login(email) {
  mem.set('otp/' + email, JSON.stringify({ sends: [] }));
  assert.equal((await call(sendCode, { email: email })).status, 200);
  var code = /(\d{6})/.exec(mails.filter(function (x) { return x.to === email && /login code/.test(x.subject); }).pop().subject)[1];
  var r = await call(verifyCode, { email: email, code: code }); assert.equal(r.status, 200, JSON.stringify(r.body)); return cookie;
}
var ok = 0, t = function (name, f) { return f().then(function () { ok++; console.log('ok  ' + name); }); };

await t('browser and webhook racing (4 calls at once): one set of pass IDs, counted once', async function () {
  for (var round = 0; round < 5; round++) {
    var c = await newOrder({ residents: [person(true), person()], dayPasses: [{ day: 'sat', name: 'Day Guest', email: 'dg' + round + '@example.com', phone: '+91 97' + String(20000000 + round) }] });
    var before = await STORE.sold(), pid = 'pay_race' + round; captured(c.orderId, pid);
    var payload = { payment: { entity: pays[pid] } };
    slow = 15; globalThis.__MBC_LOCK_WAIT = 40;
    var all = await Promise.all([call(verify, payBody(c.orderId, pid)), hookCall('payment.captured', payload), call(verify, payBody(c.orderId, pid)), hookCall('order.paid', payload)]);
    slow = 0; globalThis.__MBC_LOCK_WAIT = 5;
    all.forEach(function (r) { assert.ok([200, 202, 503].indexOf(r.status) >= 0, JSON.stringify(r)); });
    await call(verify, payBody(c.orderId, pid));   /* the browser retries a busy answer */
    var after = await STORE.sold(), rec = JSON.parse(mem.get('paid/' + c.orderId));
    assert.equal(rec.complete, true);
    assert.equal(passKeys(c.orderId).length, 3);
    assert.deepEqual(passKeys(c.orderId).sort(), STORE.passIds(rec).map(function (x) { return 'pass/' + x; }).sort());
    assert.equal(after.beds - before.beds, 1); assert.equal(after.residents - before.residents, 2); assert.equal(after.sat - before.sat, 1);
    assert.equal([...mem.keys()].filter(function (k) { return k.indexOf('count/' + c.orderId + '/') === 0; }).length, 1);
  }
});

await t('a crash half way, then a retry: never counted twice', async function () {
  var o = await paidOrder({ residents: [person(true)] }), before = await STORE.sold();
  var rec = JSON.parse(mem.get('paid/' + o.c.orderId)); rec.counted = false; rec.complete = false; mem.set('paid/' + o.c.orderId, JSON.stringify(rec));
  await STORE.finalize(o.c.orderId, rec.paymentId, 'retry');
  assert.equal((await STORE.sold()).beds, before.beds);
});

await t('two people paying for the last bed at the same moment: at least one is flagged', async function () {
  var now = await STORE.sold(), saved = mem.get('sold');
  mem.set('sold', JSON.stringify(Object.assign(JSON.parse(saved || '{}'), { beds: (saved ? JSON.parse(saved).beds || 0 : 0) + 19 - now.beds })));   /* 1 bed left */
  var a = await newOrder({ residents: [person(true)] }), b = await newOrder({ residents: [person(true)] });
  captured(a.orderId, 'pay_la'); captured(b.orderId, 'pay_lb');
  slow = 15; globalThis.__MBC_LOCK_WAIT = 40;
  await Promise.all([call(verify, payBody(a.orderId, 'pay_la')), call(verify, payBody(b.orderId, 'pay_lb'))]);
  slow = 0; globalThis.__MBC_LOCK_WAIT = 5;
  var fa = JSON.parse(mem.get('paid/' + a.orderId)).flags || [], fb = JSON.parse(mem.get('paid/' + b.orderId)).flags || [];
  assert.ok(fa.concat(fb).some(function (f) { return /beds oversold/.test(f); }), 'neither order was flagged');
  assert.equal((await STORE.sold()).beds, 21);
  assert.ok([...mem.keys()].some(function (k) { return k.indexOf('alert/') === 0; }));   /* the admins will be told */
  if (saved) mem.set('sold', saved); else mem.delete('sold');
});

await t('while another call holds the order, the webhook asks Razorpay to retry and the browser waits', async function () {
  var c = await newOrder({ dayPasses: [{ day: 'sun', name: 'Busy Bee', email: 'busy@example.com', phone: '+91 9700000001' }] });
  var p = captured(c.orderId, 'pay_busy');
  mem.set('lock/' + c.orderId, JSON.stringify({ me: 'someone', at: Date.now() }));
  assert.equal((await hookCall('payment.captured', { payment: { entity: p } })).status, 503);
  var v = await call(verify, payBody(c.orderId, 'pay_busy')); assert.equal(v.status, 202); assert.equal(v.body.busy, true);
  mem.delete('lock/' + c.orderId);
  assert.equal((await call(verify, payBody(c.orderId, 'pay_busy'))).status, 200);
});

await t('a payment for the wrong amount is ticketed but flagged "Needs check"', async function () {
  var c = await newOrder({ dayPasses: [{ day: 'sun', name: 'Odd Amount', email: 'odd@example.com', phone: '+91 9700000002' }] });
  captured(c.orderId, 'pay_odd', { amount: 100 });
  assert.equal((await call(verify, payBody(c.orderId, 'pay_odd'))).status, 200);
  var rec = JSON.parse(mem.get('paid/' + c.orderId));
  assert.match(rec.flags.join(' '), /collected INR 1, but the order total is ₹300/);
  assert.equal(at.tblf9FMuBJCEz8GBc.find(function (r) { return r.fields.fld6jDWhPfyD2ipFg === rec.ref; }).fields.fldGshaBrhYxgJpZ2, 'Needs check');
});

await t('60 code guesses at once: no more than 5 are checked', async function () {
  var o = await paidOrder({ dayPasses: [{ day: 'sat', name: 'Guess Who', email: 'guess@example.com', phone: '+91 9700000003' }] });
  mem.set('otp/guess@example.com', JSON.stringify({ sends: [] }));
  await call(sendCode, { email: 'guess@example.com' });
  var real = /(\d{6})/.exec(mails.filter(function (x) { return x.to === 'guess@example.com'; }).pop().subject)[1];
  var wrong = []; for (var i = 0; i < 60; i++) { var g = String(i).padStart(6, '0'); if (g !== real) wrong.push(g); }
  slow = 15; globalThis.__MBC_LOCK_WAIT = 40;
  var rs = await Promise.all(wrong.map(function (g) { return call(verifyCode, { email: 'guess@example.com', code: g }); }));
  slow = 0; globalThis.__MBC_LOCK_WAIT = 5;
  var checked = rs.filter(function (r) { return r.status === 401; }).length;
  assert.ok(checked <= 5, checked + ' guesses were checked');
  assert.ok(rs.every(function (r) { return r.status === 401 || r.status === 429; }));
  assert.ok(o);
});

await t('20 code requests at once send at most one email', async function () {
  await paidOrder({ dayPasses: [{ day: 'sat', name: 'Spam Me', email: 'spam@example.com', phone: '+91 9700000004' }] });
  mem.set('otp/spam@example.com', JSON.stringify({ sends: [] }));
  var before = mails.length;
  slow = 15; globalThis.__MBC_LOCK_WAIT = 40;
  await Promise.all(Array.from({ length: 20 }, function () { return call(sendCode, { email: 'spam@example.com' }); }));
  slow = 0; globalThis.__MBC_LOCK_WAIT = 5;
  assert.ok(mails.length - before <= 1, (mails.length - before) + ' emails');
});

await t('two scanners marking the same pass at once: only one mark counts', async function () {
  var o = await paidOrder({ residents: [Object.assign(person(), { meal: true })] }), id = o.rec.residents[0].pass, crew = await login('crew@makersasylum.com');
  slow = 15; globalThis.__MBC_LOCK_WAIT = 40;
  var rs = await Promise.all(Array.from({ length: 8 }, function () { return call(mark, { id: id, point: 'breakfast', day: '2027-01-20' }, crew); }));
  slow = 0; globalThis.__MBC_LOCK_WAIT = 5;
  assert.equal(rs.filter(function (r) { return r.status === 200; }).length, 1, JSON.stringify(rs.map(function (r) { return r.status; })));
  assert.ok(rs.every(function (r) { return r.status === 200 || r.status === 409; }));
});

await t('logging out ends the session, even for a copy of the cookie', async function () {
  await paidOrder({ dayPasses: [{ day: 'sun', name: 'Copy Cat', email: 'copy@example.com', phone: '+91 9700000005' }] });
  var ck = await login('copy@example.com'), copy = ck;
  assert.equal((await call(me, {}, copy)).status, 200);
  await call(logout, {}, ck);
  assert.equal((await call(me, {}, copy)).status, 401);
  /* a cookie from before session ids (no id inside) isn't accepted either */
  var oldBody = Buffer.from(JSON.stringify({ e: 'copy@example.com', x: Date.now() + 864e5 })).toString('base64url');
  var oldSig = crypto.createHmac('sha256', process.env.MBC_SECRET).update('s|' + oldBody).digest('base64url').slice(0, 43);
  assert.equal((await call(me, {}, 'mbc_s=' + oldBody + '.' + oldSig)).status, 401);
});

await t('team sessions last 7 days, others 30', async function () {
  assert.match(P.sessionCookie('crew@makersasylum.com'), /Max-Age=604800/);
  assert.match(P.sessionCookie('someone@example.com'), /Max-Age=2592000/);
});

await t('without MBC_SECRET nothing can be signed or read', async function () {
  var keep = process.env.MBC_SECRET; delete process.env.MBC_SECRET;
  assert.throws(function () { P.qrText('P-AAAAAAAA'); });
  var forged = 'MBC1.P-AAAAAAAA.' + crypto.createHmac('sha256', '').update('qr|P-AAAAAAAA').digest('base64url').slice(0, 16);
  assert.equal(P.readQr(forged), '');
  assert.equal(P.readClaim('P-AAAAAAAA.AAAAAAAAAAAAAAAAAAAAAA'), '');
  assert.equal((await qrImage(new Request('https://mbc.example/.netlify/functions/qr-image?t=x'))).status, 404);
  process.env.MBC_SECRET = keep;
});

await t('input checks: yes means true, real dates of birth, phone length', async function () {
  var b = { buyer: buyer, residents: [Object.assign(person(), { meal: 'false', stay: 'no' })] };
  var p = CORE.price(b, {});
  assert.equal(p.residents[0].meal, false); assert.equal(p.residents[0].stay, false); assert.equal(p.use.beds, 0);
  var kid = CORE.price({ buyer: buyer, residents: [person()], children: [{ name: 'Not Born', dob: '2031-01-01' }] }, {});
  assert.ok(kid.errors.some(function (e) { return /Child 1 needs a real date of birth/.test(e); }));
  var old = CORE.price({ buyer: buyer, residents: [Object.assign(person(), { dob: '1850-01-01' })] }, {});
  assert.ok(old.errors.some(function (e) { return /real date of birth/.test(e); }));
  var ph = CORE.price({ buyer: buyer, residents: [Object.assign(person(), { phone: '+91 98200112231234567' })] }, {});
  assert.ok(ph.errors.some(function (e) { return /needs a phone number/.test(e); }));
});

await t('day pass limits: a "both days" pass counts on Saturday and Sunday', async function () {
  var T = CORE.TICKETS, sat = T.festival.filter(function (f) { return f.id === 'sat'; })[0];
  sat.cap = 2;
  var s = { sat: 1, both: 0 };
  assert.equal(CORE.price({ buyer: buyer, dayPasses: [{ day: 'sat', name: 'A Aa', email: 'a1@example.com', phone: '+91 9600000001' }] }, s).errors, undefined);
  var full = CORE.price({ buyer: buyer, dayPasses: [{ day: 'both', name: 'B Bb', email: 'b1@example.com', phone: '+91 9600000002' }] }, { sat: 1, both: 1 });
  assert.match(full.errors.join(' '), /Saturday 23 Jan are sold out/);
  assert.deepEqual(CORE.overCaps({ sat: 2, both: 1 }, { both: 1 }), ['Festival passes for Saturday 23 Jan oversold: 3 of 2.']);
  sat.cap = null;
});

await t('only admins can cancel orders', async function () {
  var o = await paidOrder({ dayPasses: [{ day: 'sat', name: 'Not Yours', email: 'notyours@example.com', phone: '+91 9700000006' }] });
  var crew = await login('crew@makersasylum.com');
  assert.equal((await call(cancel, { ref: o.rec.ref }, crew)).status, 403);
  var guest = await login('notyours@example.com');
  assert.equal((await call(cancel, { ref: o.rec.ref }, guest)).status, 403);
});

await t('the team cancels an order and refunds it: the QR codes stop working, the bed goes back on sale', async function () {
  globalThis.__MBC_NOW = Date.parse('2026-12-05T12:00:00+05:30');   /* before the refund deadline */
  var res = Object.assign(person(true), { meal: true }), o = await paidOrder({ residents: [res], children: [{ name: 'Little One', dob: '2018-03-03', stay: true }] });
  var id = o.rec.residents[0].pass, kid = o.rec.children[0].pass, boss = await login('boss@makersasylum.com'), pay = pays[o.rec.paymentId];
  var beds = (await STORE.sold()).beds;
  var look = await call(cancel, { ref: o.rec.ref }, boss);
  assert.equal(look.status, 200); assert.equal(look.body.paid, pay.amount / 100); assert.equal(look.body.inTime, true);
  assert.equal(look.body.suggest, (pay.amount - pay.fee) / 100); assert.equal(look.body.passes.length, 2);
  assert.equal(refunds.length, 0);   /* looking changes nothing */
  assert.equal((await call(cancel, { ref: o.rec.ref, confirm: true, refund: pay.amount / 100 + 1 }, boss)).status, 422);   /* more than was paid */
  var done = await call(cancel, { ref: o.rec.ref, confirm: true, refund: look.body.suggest, reason: 'asked to cancel' }, boss);
  assert.equal(done.status, 200, JSON.stringify(done.body)); assert.equal(done.body.refund.amount, look.body.suggest);
  assert.equal(refunds.length, 1); assert.equal(refunds[0].amount, pay.amount - pay.fee);
  assert.equal((await call(cancel, { ref: o.rec.ref, confirm: true, refund: 1 }, boss)).status, 409);   /* no second refund */
  assert.equal(refunds.length, 1);
  /* passes: refused at the scanner, no QR code on My pass, no QR picture */
  var crew = await login('crew@makersasylum.com');
  var sc = await call(scan, { code: id, point: 'breakfast', day: '2027-01-20' }, crew);
  assert.equal(sc.status, 200); assert.equal(sc.body.valid, false); assert.equal(sc.body.cancelled, true); assert.match(sc.body.reason, /cancelled/);
  assert.equal((await call(mark, { id: id, point: 'breakfast', day: '2027-01-20' }, crew)).status, 422);
  assert.equal((await call(scan, { code: kid, point: 'bedin', day: '2027-01-17' }, crew)).body.valid, false);
  var mine = await call(me, {}, await login(res.email));
  assert.equal(mine.body.me.passes[0].cancelled !== undefined, true); assert.equal(mine.body.me.passes[0].qr, undefined);
  var img = P.imageLink(id).replace('https://mbc.example', 'http://x');
  assert.equal((await qrImage(new Request(img))).status, 404);
  /* the beds are back on sale, the email can book again, Airtable says Cancelled */
  assert.equal((await STORE.sold()).beds, beds - 2);
  assert.equal(mem.has('contact/e:' + res.email), false);
  assert.equal((await call(createOrder, { buyer: buyer, residents: [Object.assign({}, res, { stay: false })] })).status, 200);
  assert.equal(at.tblf9FMuBJCEz8GBc.find(function (r) { return r.fields.fld6jDWhPfyD2ipFg === o.rec.ref; }).fields.fldGshaBrhYxgJpZ2, 'Cancelled');
  delete globalThis.__MBC_NOW;
});

await t('after the refund deadline the suggested refund is ₹0', async function () {
  globalThis.__MBC_NOW = Date.parse('2026-12-22T12:00:00+05:30');
  var o = await paidOrder({ dayPasses: [{ day: 'sun', name: 'Too Late', email: 'late@example.com', phone: '+91 9700000007' }] }), boss = await login('boss@makersasylum.com');
  var look = await call(cancel, { ref: o.rec.ref }, boss);
  assert.equal(look.body.inTime, false); assert.equal(look.body.suggest, 0);
  delete globalThis.__MBC_NOW;
});

await t('a refund made in Razorpay: the whole order cancels it, part of it only tells the admins', async function () {
  var a = await paidOrder({ dayPasses: [{ day: 'sat', name: 'Full Refund', email: 'full@example.com', phone: '+91 9700000008' }] });
  var pa = pays[a.rec.paymentId]; pa.amount_refunded = pa.amount - pa.fee;
  var r = await hookCall('refund.processed', { refund: { entity: { id: 'rfnd_rz1', payment_id: pa.id, amount: pa.amount_refunded } }, payment: { entity: pa } });
  assert.equal(r.status, 200); assert.equal(r.body.cancelled, true);
  var p = JSON.parse(mem.get('pass/' + a.rec.dayPasses[0].pass)); assert.ok(p.void);
  assert.equal(JSON.parse(mem.get('paid/' + a.c.orderId)).cancelled.by, 'Razorpay');
  /* the same event again changes nothing */
  assert.equal((await hookCall('refund.processed', { refund: { entity: { id: 'rfnd_rz1', payment_id: pa.id } }, payment: { entity: pa } })).body.already, true);

  var b = await paidOrder({ residents: [Object.assign(person(), { meal: true })] });
  var pb = pays[b.rec.paymentId]; pb.amount_refunded = 420000;   /* just the meal pass */
  var before = [...mem.keys()].filter(function (k) { return k.indexOf('alert/') === 0; }).length;
  var rb = await hookCall('refund.created', { refund: { entity: { id: 'rfnd_rz2', payment_id: pb.id, amount: 420000 } } });   /* no payment in the event: looked up */
  assert.equal(rb.body.partial, true);
  assert.equal(JSON.parse(mem.get('pass/' + b.rec.residents[0].pass)).void, undefined);
  assert.equal([...mem.keys()].filter(function (k) { return k.indexOf('alert/') === 0; }).length, before + 1);
});

await t('reconcile: finds a payment nobody confirmed, retries Airtable, emails the admins, forgets unpaid orders', async function () {
  /* paid at Razorpay, but the browser closed and the webhook never came */
  var c = await newOrder({ dayPasses: [{ day: 'sun', name: 'Lost Tab', email: 'lost@example.com', phone: '+91 9700000009' }] });
  captured(c.orderId, 'pay_lost');
  var w = [...mem.keys()].filter(function (k) { return k.indexOf('watch/') === 0 && k.endsWith('/' + c.orderId); })[0];
  mem.set(w.replace(/watch\/\d+/, 'watch/' + (Date.now() - 20 * 60e3)), '1'); mem.delete(w);   /* 20 minutes ago */
  /* never paid, 6 days old */
  var d = await newOrder({ dayPasses: [{ day: 'sun', name: 'Gone Away', email: 'gone@example.com', phone: '+91 9700000010' }] });
  var wd = [...mem.keys()].filter(function (k) { return k.indexOf('watch/') === 0 && k.endsWith('/' + d.orderId); })[0];
  mem.set(wd.replace(/watch\/\d+/, 'watch/' + (Date.now() - 6 * 864e5)), '1'); mem.delete(wd);
  /* paid, but Airtable didn't take it for over 30 minutes */
  var s = await paidOrder({ dayPasses: [{ day: 'sun', name: 'Stuck Sync', email: 'stuck@example.com', phone: '+91 9700000011' }] });
  var sr = JSON.parse(mem.get('paid/' + s.c.orderId)); sr.airtable = { done: false, error: 'Airtable 422 INVALID_MULTIPLE_CHOICE_OPTIONS' }; mem.set('paid/' + s.c.orderId, JSON.stringify(sr));
  mem.set('todo/' + s.c.orderId, JSON.stringify({ since: Date.now() - 40 * 60e3 }));
  var realFetch = globalThis.fetch;
  globalThis.fetch = async function (url, opt) { if (url.indexOf('airtable') > 0 && JSON.parse(opt.body).records[0].fields.fld6jDWhPfyD2ipFg === sr.ref) return new Response('{"error":{"type":"INVALID_MULTIPLE_CHOICE_OPTIONS"}}', { status: 422 }); return realFetch(url, opt); };
  var before = mails.length;
  var r = await reconcile(new Request('http://x/'));
  globalThis.fetch = realFetch;
  var out = await r.json();
  assert.equal(out.found, 1); assert.equal(JSON.parse(mem.get('paid/' + c.orderId)).confirmedBy, 'reconcile');
  assert.equal(mem.has('pending/' + d.orderId), false); assert.equal(out.forgotten >= 1, true);
  var sent = mails.slice(before);
  assert.ok(sent.every(function (m) { return m.to === 'boss@makersasylum.com'; }));
  assert.ok(sent.some(function (m) { return /is stuck/.test(m.subject); }));
  assert.ok(sent.some(function (m) { return /needs a check/.test(m.subject); }));
  assert.ok(sent.some(function (m) { return /cancelled/.test(m.subject); }));
  assert.equal([...mem.keys()].filter(function (k) { return k.indexOf('alert/') === 0; }).length, 0);
  /* next run: Airtable works again, the order is finished */
  await reconcile(new Request('http://x/'));
  assert.equal(JSON.parse(mem.get('paid/' + s.c.orderId)).airtable.done, true); assert.equal(mem.has('todo/' + s.c.orderId), false);
});

await t('daily backup: orders and passes copied, login codes and sessions left out, 14 days kept', async function () {
  for (var i = 1; i <= 15; i++) backupMem.set('mbc-orders/2026-11-' + String(i).padStart(2, '0'), '{}');
  var r = await (await backup(new Request('http://x/'))).json();
  var copy = JSON.parse(backupMem.get(r.name));
  assert.ok(Object.keys(copy.data).some(function (k) { return k.indexOf('paid/') === 0; }));
  assert.ok(Object.keys(copy.data).some(function (k) { return k.indexOf('pass/') === 0; }));
  assert.equal(Object.keys(copy.data).some(function (k) { return /^(otp|revoked|rate|pending|lock)\//.test(k); }), false);
  assert.equal([...backupMem.keys()].length, 14);
});

await t('rate limits: too many calls from one address get 429; another address is fine', async function () {
  globalThis.__MBC_RATE = true;
  var from = function (ip) { return function (f, body) { return f(new Request('http://x/', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-nf-client-connection-ip': ip }, body: JSON.stringify(body) })); }; };
  var a = from('203.0.113.7'), b = from('198.51.100.9'), codes = [];
  for (var i = 0; i < 21; i++) codes.push((await a(coupon, { code: 'GUESS' + i })).status);
  assert.deepEqual(codes.slice(0, 20).filter(function (c) { return c !== 200; }), []);
  assert.equal(codes[20], 429);
  assert.equal((await b(coupon, { code: 'GUESS' })).status, 200);
  assert.equal([...mem.keys()].some(function (k) { return k.indexOf('203.0.113.7') >= 0; }), false);   /* addresses are only kept hashed */
  globalThis.__MBC_RATE = false;
});

console.log('\n' + ok + ' checks passed');
