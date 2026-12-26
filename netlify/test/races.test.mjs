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

/* pretend Airtable; Live residencies starts with the five rows in tickets-config.js */
import TICKETS_CFG from '../../site/tickets-config.js';
/* meal passes and founder beds are off sale (addonsOnSale); on here, so their checks keep running */
TICKETS_CFG.addonsOnSale = true;
/* seats x4: every resident takes a morning and an afternoon seat, and these tests sell more residents than the placeholder studios hold */
var at = { tbl3tzBzNBXfmwvGW: TICKETS_CFG.experiments.map(function (e, i) { var n = i + 1; return { id: 'recLIVE' + n, fields: { fldChltTYF2rkIUAy: e.name, flddc2bKUqAHGfVod: n, fldgnXlT7tFrqQpNo: 'Live', fldrBJYcQOBdwXNFQ: e.theme, fldsTU75laCPJ2uZ2: e.cap * 4, fldWQtcs4WZrRgXW4: e.slot === 'pm' ? 'Afternoon' : 'Morning' } }; }) };
function airtable(url, opt) {
  if (!opt.method || opt.method === 'GET') {   /* reading rows (the residency sync) */
    var tb = url.split('/').pop().split('?')[0];
    return new Response(JSON.stringify({ records: (at[tb] || []).map(function (x) { return { id: x.id, fields: Object.assign({}, x.fields) }; }) }), { status: 200 });
  }
  var table = url.split('/').pop(), b = JSON.parse(opt.body), rows = at[table] = at[table] || [];
  return new Response(JSON.stringify({ records: b.records.map(function (r) {
    var hit = rows.find(function (x) { return b.performUpsert.fieldsToMergeOn.every(function (f) { return x.fields[f] === r.fields[f]; }); });
    if (hit) Object.assign(hit.fields, r.fields); else rows.push(hit = { id: 'rec' + table.slice(3, 6) + rows.length, fields: r.fields });
    return hit;
  }) }), { status: 200 });
}
/* the website's copy of Live residencies, as reconcile.mjs would have made it */
mem.set('config/residencies', JSON.stringify({ at: Date.now(), list: TICKETS_CFG.experiments.map(function (e, i) { return { n: i + 1, rec: 'recLIVE' + (i + 1), name: e.name, theme: e.theme, cap: e.cap * 4, live: true, status: 'Live', slot: e.slot, show: {} }; }), photos: {} }));
/* pretend Razorpay: orders, payments (captured unless set otherwise), refunds */
var orders = {}, pays = {}, refunds = [], captures = [], n = 0;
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
  if ((m = /\/v1\/payments\/([^/]+)\/capture$/.exec(url))) {
    var pc = pays[decodeURIComponent(m[1])], ca = JSON.parse(opt.body).amount; captures.push(pc && pc.id);
    if (!pc || pc.status !== 'authorized' || ca !== pc.amount) return new Response('{"error":{"description":"This payment has already been captured"}}', { status: 400 });
    pc.status = 'captured';
    return new Response(JSON.stringify(pc), { status: 200 });
  }
  if ((m = /\/v1\/payments\/([^/]+)\/refund$/.exec(url))) {
    var p = pays[decodeURIComponent(m[1])], amt = JSON.parse(opt.body).amount;
    if (!p || p.amount_refunded + amt > p.amount) return new Response('{"error":{"description":"The refund amount is more than what\'s left."}}', { status: 400 });
    p.amount_refunded += amt; var rf = { id: 'rfnd_' + refunds.length, amount: amt, payment_id: p.id, notes: JSON.parse(opt.body).notes || {} }; refunds.push(rf);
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
  cancel = await fn('team-cancel'), teamOrders = await fn('team-orders'), updTicket = await fn('update-ticket'), pickRes = await fn('pick-residency'), qrImage = await fn('qr-image'), coupon = await fn('check-coupon'), reconcile = await fn('reconcile'), backup = await fn('backup');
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
function person(stay) { u++; return { name: 'Person ' + u, dob: '1990-01-01', email: 'p' + u + '@example.com', phone: '+91 98' + String(10000000 + u), experiment: [1, 5][u % 2], experiment2: [2, 4][u % 2], stay: !!stay }; }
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

await t('every session lasts 7 days, team or not', async function () {
  assert.match(P.sessionCookie('crew@makersasylum.com'), /Max-Age=604800/);
  assert.match(P.sessionCookie('someone@example.com'), /Max-Age=604800/);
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

/* the refund the Orders page fills in for the chosen passes (all that still work if none chosen) */
function policy(about, ids) {
  return Math.round(about.passes.filter(function (x) { return !x.cancelled && (!ids || ids.indexOf(x.id) >= 0); }).reduce(function (s, x) { return s + x.refund; }, 0) * 100) / 100;
}

await t('only admins can cancel orders', async function () {
  var o = await paidOrder({ dayPasses: [{ day: 'sat', name: 'Not Yours', email: 'notyours@example.com', phone: '+91 9700000006' }] });
  var crew = await login('crew@makersasylum.com');
  assert.equal((await call(cancel, { ref: o.rec.ref }, crew)).status, 403);
  var guest = await login('notyours@example.com');
  assert.equal((await call(cancel, { ref: o.rec.ref }, guest)).status, 403);
});

await t('the team cancels an order and refunds it: the QR codes stop working, the bed goes back on sale', async function () {
  globalThis.__MBC_NOW = Date.parse('2026-12-05T12:00:00+05:30');   /* before the refund deadline */
  var res = Object.assign(person(true), { meal: true }), o = await paidOrder({ residents: [res, person(true)] });
  var id = o.rec.residents[0].pass, kid = o.rec.residents[1].pass, boss = await login('boss@makersasylum.com'), pay = pays[o.rec.paymentId];
  var beds = (await STORE.sold()).beds;
  var look = await call(cancel, { ref: o.rec.ref }, boss);
  assert.equal(look.status, 200); assert.equal(look.body.paid, pay.amount / 100); assert.equal(look.body.inTime, true);
  assert.equal(look.body.passes.length, 2);
  var suggest = policy(look.body);   /* everyone: what was paid less Razorpay's fee (to the paisa) */
  assert.ok(Math.abs(suggest - (pay.amount - pay.fee) / 100) <= 0.02, suggest + ' vs ' + (pay.amount - pay.fee) / 100);
  assert.equal(refunds.length, 0);   /* looking changes nothing */
  assert.equal((await call(cancel, { ref: o.rec.ref, confirm: true, refund: pay.amount / 100 + 1 }, boss)).status, 422);   /* more than was paid */
  var done = await call(cancel, { ref: o.rec.ref, confirm: true, refund: suggest, reason: 'asked to cancel' }, boss);
  assert.equal(done.status, 200, JSON.stringify(done.body)); assert.equal(done.body.refund.amount, suggest); assert.equal(done.body.whole, true);
  assert.equal(refunds.length, 1); assert.equal(refunds[0].amount, Math.round(suggest * 100));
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
  globalThis.__MBC_NOW = Date.parse('2027-01-12T12:00:00+05:30');
  var o = await paidOrder({ dayPasses: [{ day: 'sun', name: 'Too Late', email: 'late@example.com', phone: '+91 9700000007' }] }), boss = await login('boss@makersasylum.com');
  var look = await call(cancel, { ref: o.rec.ref }, boss);
  assert.equal(look.body.inTime, false); assert.equal(policy(look.body), 0);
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
  globalThis.fetch = async function (url, opt) { if (url.indexOf('airtable') > 0 && opt.body && JSON.parse(opt.body).records[0].fields.fld6jDWhPfyD2ipFg === sr.ref) return new Response('{"error":{"type":"INVALID_MULTIPLE_CHOICE_OPTIONS"}}', { status: 422 }); return realFetch(url, opt); };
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

/* ---------- cancelling some of the people on an order ---------- */
await t('one person drops out: their pass stops, their bed goes back, the rest keep working, refund less their fee share', async function () {
  globalThis.__MBC_NOW = Date.parse('2026-12-05T12:00:00+05:30');
  var a = Object.assign(person(true), { meal: true }), b = person(), d = { day: 'sat', name: 'Day Guest', email: 'dayguest@example.com', phone: '+91 9700000031' };
  var o = await paidOrder({ residents: [a, b], dayPasses: [d] }), boss = await login('boss@makersasylum.com'), pay = pays[o.rec.paymentId];
  var ida = o.rec.residents[0].pass, idb = o.rec.residents[1].pass, idd = o.rec.dayPasses[0].pass, beds = (await STORE.sold()).beds;
  var look = await call(cancel, { ref: o.rec.ref }, boss);
  assert.equal(look.status, 200);
  var vals = look.body.passes.reduce(function (s, x) { return s + x.value; }, 0);
  assert.ok(Math.abs(vals - o.rec.total) < 0.005, 'the values add up to the total');
  var pa = look.body.passes.find(function (x) { return x.id === ida; });
  assert.ok(Math.abs(pa.fee - (pay.fee / 100) * pa.value / o.rec.total) < 0.01, 'fee share by value');
  assert.equal(pa.refund, Math.round((pa.value - pa.fee) * 100) / 100);
  var want = policy(look.body, [ida]);
  var done = await call(cancel, { ref: o.rec.ref, confirm: true, passes: [ida], refund: want, reason: 'dropped out' }, boss);
  assert.equal(done.status, 200, JSON.stringify(done.body)); assert.equal(done.body.whole, false); assert.equal(done.body.cancelled, 1);
  assert.equal(refunds[refunds.length - 1].amount, Math.round(want * 100));
  /* Razorpay tells the webhook about our refund: the order is NOT cancelled whole */
  var rf = refunds[refunds.length - 1];
  var wh = await hookCall('refund.processed', { refund: { entity: rf }, payment: { entity: pay } });
  assert.equal(wh.status, 200); assert.equal(wh.body.ours, true);
  var rec = JSON.parse(mem.get('paid/' + o.c.orderId));
  assert.equal(rec.status, 'paid'); assert.equal(rec.partly, true); assert.ok(rec.residents[0].cancelled); assert.equal(rec.residents[1].cancelled, undefined);
  assert.ok(JSON.parse(mem.get('pass/' + ida)).void); assert.equal(JSON.parse(mem.get('pass/' + idb)).void, undefined); assert.equal(JSON.parse(mem.get('pass/' + idd)).void, undefined);
  assert.equal((await STORE.sold()).beds, beds - 1);
  assert.equal([...mem.keys()].filter(function (k) { return k.indexOf('count/' + o.c.orderId + '/') === 0; }).length, 1);
  assert.equal(mem.has('contact/e:' + a.email), false); assert.equal(mem.has('contact/e:' + b.email), true);
  /* Airtable: Partly cancelled, and the date on that one person's row only */
  assert.equal(at.tblf9FMuBJCEz8GBc.find(function (x) { return x.fields.fld6jDWhPfyD2ipFg === o.rec.ref; }).fields.fldGshaBrhYxgJpZ2, 'Partly cancelled');
  assert.ok(rowOf(ida).fields.fldqM6ykTjm6zGWTx); assert.equal(rowOf(idb).fields.fldqM6ykTjm6zGWTx, null); assert.equal(rowOf(idd).fields.fldhwSLQpc8VNEPFn, null);
  /* the buyer sees that ticket as cancelled and can't edit it */
  var mine = await call(me, {}, await login(buyer.email));
  var ord = mine.body.me.orders.find(function (x) { return x.ref === o.rec.ref; });
  assert.ok(ord.tickets[0].cancelled); assert.equal(ord.tickets[1].cancelled, null);
  assert.equal((await call(updTicket, { order: o.c.orderId, kind: 'resident', i: 0, email: 'new@example.com', phone: '+91 9700000032' }, await login(buyer.email))).status, 409);
  /* the same person can't be cancelled twice; the preview now leaves them out of the policy */
  assert.equal((await call(cancel, { ref: o.rec.ref, confirm: true, passes: [ida], refund: 0 }, boss)).status, 422);
  var look2 = await call(cancel, { ref: o.rec.ref }, boss);
  assert.equal(look2.body.history.length, 1); assert.ok(look2.body.passes.find(function (x) { return x.id === ida; }).cancelled);
  /* then everyone else: the order is cancelled; Razorpay's fee was taken off once overall */
  var rest = policy(look2.body);
  var all = await call(cancel, { ref: o.rec.ref, confirm: true, passes: [idb, idd], refund: rest, reason: 'whole group out' }, boss);
  assert.equal(all.status, 200, JSON.stringify(all.body)); assert.equal(all.body.whole, true);
  assert.equal(JSON.parse(mem.get('paid/' + o.c.orderId)).status, 'cancelled');
  assert.ok(Math.abs(pay.amount_refunded - (pay.amount - pay.fee)) <= 3, 'total refunded ' + pay.amount_refunded + ' vs ' + (pay.amount - pay.fee));
  assert.equal(at.tblf9FMuBJCEz8GBc.find(function (x) { return x.fields.fld6jDWhPfyD2ipFg === o.rec.ref; }).fields.fldGshaBrhYxgJpZ2, 'Cancelled');
  assert.ok(rowOf(idb).fields.fldqM6ykTjm6zGWTx); assert.ok(rowOf(idd).fields.fldhwSLQpc8VNEPFn);
  delete globalThis.__MBC_NOW;
});

await t('children can\'t be left on an order without an adult resident', async function () {
  var adult = person(), teen = Object.assign(person(), { dob: '2011-06-01' });
  /* a 15-year-old can only join Studio Experiments open to 13–17 */
  var E = CORE.TICKETS.experiments, open = [teen.experiment, teen.experiment2];
  open.forEach(function (n) { E[n - 1].teens = true; });
  try { var o = await paidOrder({ residents: [adult, teen], children: [{ name: 'Small One', dob: '2019-02-02' }] }); }
  finally { open.forEach(function (n) { E[n - 1].teens = false; }); }
  var boss = await login('boss@makersasylum.com');
  var r1 = await call(cancel, { ref: o.rec.ref, confirm: true, passes: [o.rec.residents[0].pass], refund: 0 }, boss);
  assert.equal(r1.status, 422); assert.match(r1.body.message, /adult/);
  assert.equal(JSON.parse(mem.get('pass/' + o.rec.residents[0].pass)).void, undefined);
  /* nor can the adult go with the child and leave the 15-year-old alone */
  r1 = await call(cancel, { ref: o.rec.ref, confirm: true, passes: [o.rec.residents[0].pass, o.rec.children[0].pass], refund: 0 }, boss);
  assert.equal(r1.status, 422); assert.match(r1.body.message, /under-18 residents/);
  /* cancelling the teenager is fine: the adult stays */
  assert.equal((await call(cancel, { ref: o.rec.ref, confirm: true, passes: [o.rec.residents[1].pass], refund: 0 }, boss)).status, 200);
  /* adult and child together is fine too (that's everyone left: the order is cancelled) */
  var r3 = await call(cancel, { ref: o.rec.ref, confirm: true, passes: [o.rec.residents[0].pass, o.rec.children[0].pass], refund: 0 }, boss);
  assert.equal(r3.status, 200); assert.equal(r3.body.whole, true);
});

await t('a payment that was never collected: nothing to refund, ₹0 suggested, cancelling still works', async function () {
  var o = await paidOrder({ dayPasses: [{ day: 'sun', name: 'Held Pay', email: 'heldpay@example.com', phone: '+91 9700000033' }] }), boss = await login('boss@makersasylum.com');
  pays[o.rec.paymentId].status = 'authorized';
  var look = await call(cancel, { ref: o.rec.ref }, boss);
  assert.equal(look.body.held, true); assert.equal(look.body.left, 0);
  assert.equal((await call(cancel, { ref: o.rec.ref, confirm: true, refund: 10 }, boss)).status, 422);
  assert.equal((await call(cancel, { ref: o.rec.ref, confirm: true, refund: 0 }, boss)).status, 200);
});

await t('the Orders list: admins see every order with its people and status; others can\'t', async function () {
  var o = await paidOrder({ dayPasses: [{ day: 'sat', name: 'Listed Person', email: 'listed@example.com', phone: '+91 9700000034' }] });
  async function list(ck) { var res = await teamOrders(new Request('http://x/', { method: 'GET', headers: { Cookie: ck } })); return { status: res.status, body: await res.json() }; }
  assert.equal((await list(await login('crew@makersasylum.com'))).status, 403);
  var l = await list(await login('boss@makersasylum.com'));
  assert.equal(l.status, 200);
  var row = l.body.orders.find(function (x) { return x.ref === o.rec.ref; });
  assert.equal(row.status, 'paid'); assert.equal(row.people[0].name, 'Listed Person'); assert.equal(row.buyer, buyer.name);
  assert.ok(l.body.orders.some(function (x) { return x.status === 'partly' || x.status === 'cancelled'; }));
  for (var i = 1; i < l.body.orders.length; i++) assert.ok(String(l.body.orders[i - 1].paidAt) >= String(l.body.orders[i].paidAt), 'newest first');
});

/* ---------- payments the bank approved but nobody collected ---------- */
await t('an approved payment is collected by the website, then ticketed', async function () {
  var c = await newOrder({ residents: [person()] }), pid = 'pay_held' + c.orderId;
  captured(c.orderId, pid, { status: 'authorized' });
  var v = await call(verify, payBody(c.orderId, pid));
  assert.equal(v.status, 200, JSON.stringify(v.body));
  assert.equal(pays[pid].status, 'captured');
  assert.equal(passKeys(c.orderId).length, 1);
});

await t('a held payment for the wrong amount is never collected', async function () {
  var c = await newOrder({ residents: [person()] }), pid = 'pay_odd' + c.orderId;
  captured(c.orderId, pid, { status: 'authorized' }); pays[pid].amount -= 100;
  var v = await call(verify, payBody(c.orderId, pid));
  assert.equal(v.status, 202); assert.equal(pays[pid].status, 'authorized');
  assert.equal(captures.indexOf(pid), -1, 'no capture was even tried');
  assert.equal(mem.has('paid/' + c.orderId), false);
});

await t('the background job collects a payment left held (browser closed), then tickets it', async function () {
  var c = await newOrder({ residents: [person()] }), pid = 'pay_late' + c.orderId;
  captured(c.orderId, pid, { status: 'authorized' });
  var w = [...mem.keys()].find(function (k) { return k.indexOf('watch/') === 0 && k.endsWith('/' + c.orderId); });
  mem.delete(w); mem.set('watch/' + (Date.now() - 20 * 60e3) + '/' + c.orderId, '1');   /* 20 minutes old */
  await reconcile();
  assert.equal(pays[pid].status, 'captured');
  assert.ok(mem.has('paid/' + c.orderId)); assert.equal(passKeys(c.orderId).length, 1);
});

/* ---------- residencies picked after booking, and reminders ---------- */
var IST = function (d) { return Date.parse(d + 'T12:00:00+05:30'); };
var later = function () { return Object.assign(person(), { experiment: 'later', experiment2: 'later' }); };
var NOT = CORE.TICKETS.residency.notChosen;
function rowOf(passId) { for (var tb in at) { var x = at[tb].find(function (row) { return Object.values(row.fields).indexOf(passId) >= 0; }); if (x) return x; } return null; }
function mailsTo(to, re) { return mails.filter(function (m) { return m.to === to && re.test(m.subject); }); }
var early1, early2;
/* these checks use a deadline with a grace period (21 Dec, grace until 23 Dec), so that machinery stays
   tested; the live dates (4 Jan, no grace) are checked at the end */
var LIVE_PICK = CORE.TICKETS.residency;
CORE.TICKETS.residency = Object.assign({}, LIVE_PICK, { softBy: '2026-12-21', pickBy: '2026-12-23' });

await t('early bird: book without residencies, then pick the afternoon one and the morning one, each locked in (only once)', async function () {
  globalThis.__MBC_NOW = IST('2026-12-10');
  early1 = await paidOrder({ residents: [later()] });
  var res = early1.rec.residents[0], pass = JSON.parse(mem.get('pass/' + res.pass));
  assert.equal(res.experiment, 0); assert.equal(res.experiment2, 0); assert.equal(pass.experiment, ''); assert.equal(pass.experiment2, '');
  assert.ok(mem.has('nopick/' + res.pass)); assert.ok(mem.has('unclaimed/' + res.pass));
  assert.deepEqual(rowOf(res.pass).fields.fld0TYNCi3z9plL9L, [], 'Airtable: Morning residency empty (not chosen yet)');
  assert.deepEqual(rowOf(res.pass).fields.fldpCOrL2nbA5aUAa, [], 'Airtable: Afternoon residency empty');
  var ck = await login(res.email), m = await call(me, {}, ck);
  assert.equal(m.body.me.pick.open, true); assert.equal(m.body.me.pick.grace, false); assert.equal(m.body.me.pick.soft, '2026-12-21');
  assert.deepEqual(m.body.me.pick.studios.map(function (s) { return s.slot; }), ['am', 'pm', 'am', 'pm', 'am', 'pm'], 'the pickers know each studio\'s slot');
  var before = (await STORE.sold()).exp[1] || 0;
  var p = await call(pickRes, { pass: res.pass, exp: 2 }, ck);   /* No. 2 runs in the afternoons */
  assert.equal(p.status, 200, JSON.stringify(p.body)); assert.equal(p.body.slot, 'pm');
  var saved = JSON.parse(mem.get('pass/' + res.pass));
  assert.equal(saved.experiment2, p.body.experiment2); assert.equal(saved.expN2, 2); assert.equal(saved.experiment, '', 'the morning one is still open');
  assert.equal((await STORE.sold()).exp[1], before + 1);
  assert.ok(mem.has('nopick/' + res.pass), 'still has the morning one to pick');
  assert.equal(mailsTo(res.email, /locked in/).length, 1);
  assert.match(mailsTo(res.email, /locked in/)[0].text, /Afternoon: Experiment 02/);
  assert.match(mailsTo(res.email, /locked in/)[0].text, /morning one is still to pick/);
  assert.deepEqual(rowOf(res.pass).fields.fldpCOrL2nbA5aUAa, ['recLIVE2'], 'Airtable has the afternoon pick');
  var again = await call(pickRes, { pass: res.pass, exp: 4 }, ck);   /* another afternoon one */
  assert.equal(again.status, 409); assert.match(again.body.message, /afternoon residency is already locked in/);
  assert.equal(JSON.parse(mem.get('pass/' + res.pass)).experiment2, p.body.experiment2);
  var am = await call(pickRes, { pass: res.pass, exp: 1 }, ck);   /* No. 1 runs in the mornings */
  assert.equal(am.status, 200, JSON.stringify(am.body)); assert.equal(am.body.slot, 'am');
  assert.equal(mem.has('nopick/' + res.pass), false, 'both picked');
  assert.deepEqual(rowOf(res.pass).fields.fld0TYNCi3z9plL9L, ['recLIVE1']);
  assert.deepEqual(rowOf(res.pass).fields.fldpCOrL2nbA5aUAa, ['recLIVE2'], 'the afternoon pick is kept');
  assert.equal((await call(pickRes, { pass: res.pass, exp: 3 }, ck)).status, 409);
  assert.ok(m.body.me.passes.some(function (x) { return x.id === res.pass; }));
  /* someone else can't pick for this pass */
  var other = await login('p1@example.com');
  assert.equal((await call(pickRes, { pass: res.pass, exp: 1 }, other)).status, 403);
});

await t('the buyer picks for their residents: full studios refused, grace period after 21 Dec, closed after 23 Dec', async function () {
  globalThis.__MBC_NOW = IST('2026-12-12');
  early2 = await paidOrder({ residents: [later(), later()] });
  var a = early2.rec.residents[0], b = early2.rec.residents[1], ck = await login(buyer.email);
  var E = CORE.TICKETS.experiments[2], cap = E.cap; E.cap = (await STORE.sold()).exp[2] || 0;   /* Experiment 03 is full */
  var full = await call(pickRes, { pass: a.pass, exp: 3 }, ck);
  E.cap = cap;
  assert.equal(full.status, 409); assert.match(full.body.message, /full/);
  assert.equal((await call(pickRes, { pass: a.pass, exp: 1 }, ck)).status, 200);
  globalThis.__MBC_NOW = IST('2026-12-24');
  var shut = await call(pickRes, { pass: b.pass, exp: 1 }, ck);
  assert.equal(shut.status, 409); assert.match(shut.body.message, /closed/);
  assert.equal((await call(me, {}, ck)).body.me.pick.open, false);
  globalThis.__MBC_NOW = IST('2026-12-22');
  var m = await call(me, {}, ck);
  assert.equal(m.body.me.pick.open, true); assert.equal(m.body.me.pick.grace, true);
  globalThis.__MBC_NOW = IST('2026-12-10');
});

await t('reminders: residents who haven\'t picked (14, 20 and 22 Dec), then the admins after 23 Dec', async function () {
  var b = early2.rec.residents[1];
  mails.length = 0;
  globalThis.__MBC_NOW = IST('2026-12-14'); await reconcile(); await reconcile();
  assert.equal(mailsTo(b.email, /Pick your residencies by 21 Dec/).length, 1, 'once, even if the job runs twice');
  assert.equal(mailsTo(early1.rec.residents[0].email, /residenc/).length, 0, 'not to someone who already picked both');
  assert.equal(mailsTo(early2.rec.residents[0].email, /Pick your residencies/).length, 1, 'to someone with only the morning one picked');
  globalThis.__MBC_NOW = IST('2026-12-17'); await reconcile();
  assert.equal(mailsTo(b.email, /residenc/).length, 1, 'nothing on other days');
  globalThis.__MBC_NOW = IST('2026-12-20'); await reconcile();
  globalThis.__MBC_NOW = IST('2026-12-22'); await reconcile();
  assert.equal(mailsTo(b.email, /Pick your residencies by 21 Dec/).length, 2);
  assert.equal(mailsTo(b.email, /Last chance: pick your residencies by 23 Dec/).length, 1);
  globalThis.__MBC_NOW = IST('2026-12-24'); await reconcile(); await reconcile();
  var al = mailsTo('boss@makersasylum.com', /need a residency/);
  assert.equal(al.length, 1); assert.ok(al[0].text.indexOf(b.pass) >= 0);
});

await t('the team assigns or changes a residency in Airtable: the pass follows, the seat moves, the resident is emailed', async function () {
  var b = early2.rec.residents[1], a = early1.rec.residents[0], E3 = CORE.TICKETS.experiments[2], label = E3.name + ' · ' + E3.theme;
  var E4 = CORE.TICKETS.experiments[3], label4 = E4.name + ' · ' + E4.theme;
  var before = await STORE.sold();
  [b, a].forEach(function (x) { rowOf(x.pass).fields.fld0TYNCi3z9plL9L = ['recLIVE3']; });   /* the team puts both in No. 3 (a morning one) */
  mails.length = 0;
  await reconcile();
  assert.equal(JSON.parse(mem.get('pass/' + b.pass)).experiment, label);
  assert.equal(JSON.parse(mem.get('pass/' + a.pass)).experiment, label, 'a locked-in pick can be changed by the team');
  assert.equal(JSON.parse(mem.get('pass/' + a.pass)).expN2, 2, 'the afternoon one is left alone');
  assert.equal(mailsTo(b.email, /residency was updated/).length, 1);
  assert.equal(mailsTo(a.email, /residency was updated/).length, 1);
  var after = await STORE.sold();
  assert.equal(after.exp[2] - (before.exp[2] || 0), 2); assert.equal((before.exp[0] || 0) - after.exp[0], 1);
  assert.ok(mem.has('nopick/' + b.pass), 'b still has no afternoon one');
  await reconcile();
  assert.equal(mailsTo(b.email, /residency was updated/).length, 1, 'no second email');
  /* the afternoon column too */
  rowOf(b.pass).fields.fldpCOrL2nbA5aUAa = ['recLIVE4'];
  await reconcile();
  assert.equal(JSON.parse(mem.get('pass/' + b.pass)).experiment2, label4);
  assert.equal(JSON.parse(mem.get('pass/' + b.pass)).experiment, label, 'the morning one stays');
  assert.equal(mem.has('nopick/' + b.pass), false);
  assert.equal(mailsTo(b.email, /residency was updated/).length, 2);
  /* an afternoon residency put in the morning column: nothing changes, the admins are told once */
  rowOf(a.pass).fields.fld0TYNCi3z9plL9L = ['recLIVE4'];
  await reconcile(); await reconcile();
  assert.equal(JSON.parse(mem.get('pass/' + a.pass)).experiment, label);
  assert.equal(mailsTo('boss@makersasylum.com', /wrong column/).length, 1);
  rowOf(a.pass).fields.fld0TYNCi3z9plL9L = ['recLIVE3'];
});

await t('a pass for one Studio Experiment: one pick finishes it, one reminder text, and the team can move it to the other half of the day', async function () {
  globalThis.__MBC_NOW = IST('2026-12-10');
  var one = function () { return Object.assign(later(), { studios: 1 }); };
  var o = await paidOrder({ residents: [one(), one(), one()] }), a = o.rec.residents[0], b = o.rec.residents[1], c = o.rec.residents[2];
  assert.equal(o.rec.total, 3 * CORE.TICKETS.resident.one.early); assert.equal(a.studios, 1);
  assert.ok(mem.has('nopick/' + a.pass)); assert.equal(JSON.parse(mem.get('pass/' + a.pass)).studios, 1);
  mails.length = 0;
  globalThis.__MBC_NOW = IST('2026-12-14'); await reconcile();
  assert.equal(mailsTo(a.email, /Pick your residency by 21 Dec/).length, 1); assert.doesNotMatch(mailsTo(a.email, /Pick your/)[0].text, /both/);
  /* pick the afternoon one: done, and a morning one is refused */
  assert.equal(rowOf(a.pass).fields.fldJztWnMhirVRWyD, 'One Studio Experiment', 'Airtable: Pass type');
  var ck = await login(a.email), m = await call(me, {}, ck);
  assert.equal(m.body.me.passes[0].studios, 1); assert.equal(m.body.me.pick.open, true);
  var before = await STORE.sold(), p = await call(pickRes, { pass: a.pass, exp: 2 }, ck);
  assert.equal(p.status, 200, JSON.stringify(p.body)); assert.equal(p.body.me.pick, undefined, 'nothing left to pick');
  assert.equal(mem.has('nopick/' + a.pass), false);
  assert.match(mailsTo(a.email, /locked in/)[0].text, /other half of each day is yours/); assert.doesNotMatch(mailsTo(a.email, /locked in/)[0].text, /still to pick/);
  var no = await call(pickRes, { pass: a.pass, exp: 1 }, ck);
  assert.equal(no.status, 409); assert.match(no.body.message, /for one Studio Experiment/);
  /* both halves picked at the same moment (two tabs): only one is saved */
  ck = await login(b.email); slow = 6;
  var two = await Promise.all([call(pickRes, { pass: b.pass, exp: 1 }, ck), call(pickRes, { pass: b.pass, exp: 2 }, ck)]); slow = 0;
  assert.equal(two.filter(function (x) { return x.status === 200; }).length, 1, JSON.stringify(two.map(function (x) { return x.body.message; })));
  var pb = JSON.parse(mem.get('pass/' + b.pass)); assert.equal(!!pb.expN + !!pb.expN2, 1);
  var after = await STORE.sold(), sum = function (x) { return x.exp.reduce(function (s, v) { return s + v; }, 0); };
  assert.equal(sum(after) - sum(before), 2, 'one seat each');
  /* the team moves a to the mornings: clears one column, fills the other */
  var f = rowOf(a.pass).fields; f.fldpCOrL2nbA5aUAa = []; f.fld0TYNCi3z9plL9L = ['recLIVE1'];
  var s0 = await STORE.sold(); await reconcile(); var s1 = await STORE.sold(), pa = JSON.parse(mem.get('pass/' + a.pass));
  assert.equal(pa.expN, 1); assert.equal(pa.expN2, 0); assert.equal(pa.experiment2, '');
  assert.equal(s1.exp[0] - s0.exp[0], 1); assert.equal(s0.exp[1] - s1.exp[1], 1);
  assert.equal(mailsTo(a.email, /residency was updated/).length, 1);
  /* both columns filled: nothing changes, the admins are told once */
  f = rowOf(a.pass).fields; f.fldpCOrL2nbA5aUAa = ['recLIVE4'];
  await reconcile(); await reconcile();
  assert.equal(JSON.parse(mem.get('pass/' + a.pass)).expN2, 0); assert.equal(mailsTo('boss@makersasylum.com', /one-studio pass with two/).length, 1);
  f.fldpCOrL2nbA5aUAa = [];
  /* the team picks for c, who never did */
  rowOf(c.pass).fields.fldpCOrL2nbA5aUAa = ['recLIVE4']; await reconcile();
  assert.equal(JSON.parse(mem.get('pass/' + c.pass)).expN2, 4); assert.equal(mem.has('nopick/' + c.pass), false);
});

await t('unclaimed passes: reminders 21, 14, 7 and 3 days before, then the admins; claimed passes are left alone', async function () {
  var o = await paidOrder({ residents: [person()], dayPasses: [{ day: 'sun', name: 'Sunday Guest', email: 'sunday@example.com', phone: '+91 9733300011' }] });
  var res = o.rec.residents[0];
  var claimed = early1.rec.residents[0].email;   /* logged in earlier, so claimed */
  mails.length = 0;
  var days = ['2026-12-28', '2027-01-04', '2027-01-11', '2027-01-15'];   /* 21, 14, 7, 3 days before 18 Jan */
  for (var i = 0; i < days.length; i++) { globalThis.__MBC_NOW = IST(days[i]); await reconcile(); await reconcile(); }
  var got = mailsTo(res.email, /Claim your pass/);
  assert.deepEqual(got.map(function (m) { return /: (\d+) days/.exec(m.subject)[1]; }), ['21', '14', '7', '3']);
  assert.ok(got[0].html.indexOf(P.claimLink(res.pass).replace(/&/g, '&amp;')) >= 0, 'the claim link is a button');
  assert.equal(mailsTo(claimed, /Claim your pass/).length, 0);
  assert.equal(mailsTo('sunday@example.com', /Claim your pass/).length, 0, 'the Sunday pass starts later');
  assert.equal(mailsTo('boss@makersasylum.com', /still not claimed/).length, 0);
  globalThis.__MBC_NOW = IST('2027-01-16'); await reconcile(); await reconcile();
  var al = mailsTo('boss@makersasylum.com', /still not claimed/);
  assert.equal(al.length, 1); assert.ok(al[0].text.indexOf(res.pass) >= 0); assert.equal(al[0].text.indexOf(early1.rec.residents[0].pass), -1);
  globalThis.__MBC_NOW = IST('2027-01-20');   /* the Sunday pass: 3 days before 24 Jan is 21 Jan */
  await reconcile();
  globalThis.__MBC_NOW = IST('2027-01-21'); await reconcile();
  assert.equal(mailsTo('sunday@example.com', /Claim your pass: 3 days/).length, 1);
  delete globalThis.__MBC_NOW;
});

/* ---------- logging in with a phone number; 7-day logins ---------- */
var wa = [];
globalThis.__MBC_WA = async function (to, template, comps) { wa.push({ to: to, code: comps[0].parameters[0].text }); };
process.env.WHATSAPP_TOKEN = 'wa_FAKE'; process.env.WHATSAPP_PHONE_ID = '000';   /* pretend WhatsApp is switched on from here */
async function phoneLogin(phone) {
  mem.forEach(function (v, k) { if (k.indexOf('otp/') === 0) mem.delete(k); });
  wa.length = 0;
  var s1 = await call(sendCode, { phone: phone }); assert.equal(s1.status, 200, JSON.stringify(s1.body));
  return wa.length ? wa[0] : null;
}

await t('log in with the phone on your pass: the code comes on WhatsApp and opens the same account', async function () {
  var o = await paidOrder({ residents: [person()] }), res = o.rec.residents[0];
  var typed = res.phone.replace('+91 ', '');   /* typed without +91 */
  var got = await phoneLogin(typed);
  assert.ok(got, 'a WhatsApp code was sent'); assert.equal(got.to, res.phone.replace(/\D/g, ''));
  assert.equal((await call(verifyCode, { phone: typed, code: '000000' })).status, 401);
  cookie = '';
  var v = await call(verifyCode, { phone: '0' + typed, code: got.code });
  assert.equal(v.status, 200, JSON.stringify(v.body));
  assert.equal(v.body.me.email, res.email);
  assert.ok(v.body.me.passes.some(function (p) { return p.id === res.pass; }));
  assert.ok(JSON.parse(mem.get('pass/' + res.pass)).claimedAt, 'logging in by phone claims the pass too');
});

await t('phone login answers the same for unknown numbers, and a number shared by two people can\'t log in by phone', async function () {
  assert.equal(await phoneLogin('+91 90000 00001'), null);
  var shared = '+91 9988776655';
  /* bookings refuse a phone that's already on a pass, but older records or a team edit could share one */
  var o1 = await paidOrder({ residents: [Object.assign(person(), { phone: shared })] }), o2 = await paidOrder({ residents: [person()] });
  var p2 = JSON.parse(mem.get('pass/' + o2.rec.residents[0].pass)); p2.phone = shared; mem.set('pass/' + p2.id, JSON.stringify(p2));
  await P.linkPhone(shared, p2.email);
  assert.equal((await P.emailsForPhone(shared)).length, 2);
  assert.equal(await phoneLogin(shared), null);
  assert.equal((await call(sendCode, { phone: '12ab' })).status, 400);
});

await t('the buyer changes a phone: the new number logs in, the old one doesn\'t', async function () {
  var o = await paidOrder({ residents: [person()] }), res = o.rec.residents[0], ck = await login(buyer.email);
  var u = await call(updTicket, { order: o.c.orderId, kind: 'resident', i: 0, email: res.email, phone: '+91 9123456780' }, ck);
  assert.equal(u.status, 200, JSON.stringify(u.body));
  assert.equal(await phoneLogin(res.phone), null);
  assert.ok(await phoneLogin('9123456780'));
});

await t('a login lasts 7 days on that device, team or not', async function () {
  var c1 = await call(verifyCode, { email: 'x@example.com', code: '1' });   /* (wrong: no cookie) */
  assert.equal(c1.status, 400);
  [P.sessionCookie('p3@example.com'), P.sessionCookie('crew@makersasylum.com')].forEach(function (sc) {
    assert.match(sc, /Max-Age=604800/);
    var body = JSON.parse(Buffer.from(sc.split('=')[1].split('.')[0], 'base64url').toString());
    assert.ok(Math.abs(body.x - (Date.now() + 7 * 864e5)) < 60e3);
  });
  /* a cookie whose 7 days are up is refused */
  var real = Date.now, sc = P.sessionCookie('p3@example.com').split(';')[0];
  assert.ok(await P.readSession(new Request('http://x/', { headers: { Cookie: sc } })));
  Date.now = function () { return real() + 7 * 864e5 + 1000; };
  try { assert.equal(await P.readSession(new Request('http://x/', { headers: { Cookie: sc } })), null); } finally { Date.now = real; }
});

await t('studios that don\'t pair up (one morning + one afternoon Studio Experiment, same seats): the admins are told once per change', async function () {
  var live = at.tbl3tzBzNBXfmwvGW;
  function studio(n, rec) { live[n - 1].fields.fldx48ZCpdTEKuW9V = rec ? [rec] : undefined; live[n - 1].fields.fldyY06e33Xr8H5Sg = rec ? ['Studio ' + rec.slice(-1)] : undefined; }
  studio(1, 'recSA'); studio(2, 'recSA'); studio(3, 'recSB'); studio(4, 'recSB'); studio(5, 'recSC'); studio(6, null);
  mails.length = 0;
  await reconcile(); await reconcile();
  var got = mailsTo('boss@makersasylum.com', /don't pair up/);
  assert.equal(got.length, 1);
  assert.match(got[0].text, /No\. 6 Experiment 06 has no studio linked/);
  assert.match(got[0].text, /Studio C has no afternoon Studio Experiment/);
  studio(6, 'recSC');
  await reconcile(); await reconcile();
  assert.equal(mailsTo('boss@makersasylum.com', /don't pair up/).length, 1, 'all paired now: nothing more');
  assert.equal(mailsTo('boss@makersasylum.com', /seats don't match/).length, 0, 'the placeholders have 32 + 32 seats');
});

await t('the live dates: early bird and "Decide later" until 31 Dec, picking until the end of 4 Jan with no grace period', async function () {
  CORE.TICKETS.residency = LIVE_PICK;
  var RZ = await import('../lib/residency.mjs');
  assert.equal(CORE.TICKETS.earlyBirdEnds, '2026-12-31T23:59:59+05:30');
  assert.equal(CORE.earlyBird(Date.parse('2026-12-31T23:59:00+05:30')), true); assert.equal(CORE.earlyBird(Date.parse('2027-01-01T00:00:30+05:30')), false);
  assert.equal(LIVE_PICK.softBy, '2027-01-04'); assert.equal(LIVE_PICK.pickBy, '2027-01-04');
  globalThis.__MBC_NOW = IST('2027-01-04'); assert.equal(RZ.pickOpen(), true); assert.equal(RZ.pickGrace(), false);
  globalThis.__MBC_NOW = IST('2027-01-05'); assert.equal(RZ.pickOpen(), false);
  delete globalThis.__MBC_NOW;
});

await t('orders counted before afternoon seats were: reconcile rewrites their count once, and nothing is counted twice', async function () {
  globalThis.__MBC_NOW = Date.parse('2026-12-10T12:00:00+05:30');
  var o = await paidOrder({ residents: [person()] }), id = o.c.orderId;
  var keys = [...mem.keys()].filter(function (k) { return k.indexOf('count/' + id + '/') === 0; });
  assert.equal(keys.length, 1); assert.match(keys[0], /\.y/);
  var before = await STORE.sold();
  /* make it look like a key from before (no y) */
  var old = keys[0].replace(/\.y[\d-]*$/, ''); mem.set(old, mem.get(keys[0])); mem.delete(keys[0]);
  var n = await STORE.afternoonCounts(function () { return true; });
  assert.ok(n >= 1);
  var now = [...mem.keys()].filter(function (k) { return k.indexOf('count/' + id + '/') === 0; });
  assert.deepEqual(now, keys, 'the same key as a new order would get');
  var after = await STORE.sold();
  assert.equal(after.residents, before.residents); assert.deepEqual(after.exp, before.exp); assert.deepEqual(after.exp2.slice(0, 10), before.exp2.slice(0, 10));
  assert.equal(await STORE.afternoonCounts(function () { return true; }), 0, 'done once');
  delete globalThis.__MBC_NOW;
});

console.log('\n' + ok + ' checks passed');
