/* Passes, QR codes, login and the team app, run locally with pretend Razorpay,
   Airtable, email and WhatsApp. No network, no real keys. Run: npm test */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

var mem = new Map();
globalThis.__MBC_LOCK_WAIT = 5;   /* the order lock waits 0.5 s on Netlify; no need here */
globalThis.__MBC_STORE = {
  get: async function (k) { return mem.has(k) ? JSON.parse(mem.get(k)) : null; },
  setJSON: async function (k, v) { mem.set(k, JSON.stringify(v)); },
  delete: async function (k) { mem.delete(k); },
  list: async function (o) { return { blobs: [...mem.keys()].filter(function (k) { return k.indexOf(o.prefix) === 0; }).map(function (k) { return { key: k }; }) }; }
};
globalThis.__MBC_RATE = false;   /* rate limits have their own test (races.test.mjs) */
var at = {};
globalThis.fetch = async function (url, opt) {
  if (url.indexOf('https://api.razorpay.com/v1/payments/') === 0) return new Response(JSON.stringify({ id: 'pay_1', order_id: globalThis.__lastOrder, status: 'captured' }), { status: 200 });   /* the money was collected */
  if (url.indexOf('https://api.airtable.com/v0/appluoInSWbZ7x3uS/') === 0) {
    var table = url.split('/').pop(), b = JSON.parse(opt.body), rows = at[table] = at[table] || [];
    return new Response(JSON.stringify({ records: b.records.map(function (r) {
      var hit = rows.find(function (x) { return b.performUpsert.fieldsToMergeOn.every(function (f) { return x.fields[f] === r.fields[f]; }); });
      if (hit) Object.assign(hit.fields, r.fields); else rows.push(hit = { id: 'rec' + rows.length, fields: r.fields });
      return hit;
    }) }), { status: 200 });
  }
  var b2 = JSON.parse(opt.body);
  globalThis.__lastOrder = 'order_P' + Math.random().toString(36).slice(2, 8);
  return new Response(JSON.stringify({ id: globalThis.__lastOrder, amount: b2.amount, currency: 'INR' }), { status: 200 });
};
var mails = [], was = [];
globalThis.__MBC_MAIL = async function (m) { mails.push(m); };
globalThis.__MBC_WA = async function (to, tpl, comp) { was.push({ to: to, tpl: tpl, comp: comp }); };
process.env.RAZORPAY_KEY_ID = 'rzp_test_FAKE'; process.env.RAZORPAY_KEY_SECRET = 'test_secret'; process.env.RAZORPAY_WEBHOOK_SECRET = 'hook';
process.env.AIRTABLE_TOKEN = 'pat_FAKE';
process.env.MBC_SECRET = 'test-secret-that-is-long-enough-0123456789';
process.env.MBC_TEAM = 'crew@makersasylum.com, lead@makersasylum.com';
process.env.URL = 'https://mbc.example';

var fn = async function (name) { return (await import('../functions/' + name + '.mjs')).default; };
var createOrder = await fn('create-order'), verify = await fn('verify-payment'), sendCode = await fn('send-code'), verifyCode = await fn('verify-code'),
  me = await fn('me'), update = await fn('update-ticket'), scan = await fn('team-scan'), mark = await fn('team-mark'), optin = await fn('whatsapp-optin'), qrImage = await fn('qr-image');
var P = await import('../lib/passes.mjs');
/* meal passes and founder beds are off sale (addonsOnSale); on here, so their checks keep running */
(await import('../lib/core.mjs')).TICKETS.addonsOnSale = true;

var cookie = '';
var call = async function (f, body, ck) {
  var h = { 'Content-Type': 'application/json' }; if (ck) h.Cookie = ck;
  var r = await f(new Request('http://x/', { method: 'POST', headers: h, body: JSON.stringify(body) }));
  var sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  return { status: r.status, body: await r.json() };
};
var get = async function (f, qs, ck) { var r = await f(new Request('http://x/' + (qs || ''), { headers: ck ? { Cookie: ck } : {} })); return { status: r.status, body: await r.json() }; };
var codeFor = function (to) { var m = mails.filter(function (x) { return x.to === to && /login code/.test(x.subject); }).pop(); return m && /(\d{6})/.exec(m.subject)[1]; };
var login = async function (email) {
  var ex = mem.get('otp/' + email); if (ex) { var o = JSON.parse(ex); o.sends = []; mem.set('otp/' + email, JSON.stringify(o)); }   /* skip the 30 s resend wait */
  assert.equal((await call(sendCode, { email: email })).status, 200);
  var r = await call(verifyCode, { email: email, code: codeFor(email) });
  assert.equal(r.status, 200, JSON.stringify(r.body)); return cookie;
};

var ok = 0, t = function (name, f) { return f().then(function () { ok++; console.log('ok  ' + name); }); };

/* a paid order: buyer Meera, residents Asha (meal) + Dev, child Kabir, day pass Ravi (Saturday) */
var c = await call(createOrder, { buyer: { name: 'Meera Iyer', email: 'meera@example.com', phone: '+91 9820011223', state: 'Goa' },
  residents: [{ name: 'Asha Rao', dob: '1991-08-14', email: 'asha@example.com', phone: '+91 9820011224', experiment: 1, experiment2: 2, meal: true },
              { name: 'Dev Rao', dob: '1988-02-02', email: 'dev@example.com', phone: '+91 9820044556', experiment: 3, experiment2: 4 }],
  children: [{ name: 'Kabir Rao', dob: '2017-05-20', meal: true }],
  dayPasses: [{ day: 'sat', name: 'Ravi Shah', email: 'ravi@example.com', phone: '+91 9820099887' }], updates: true });
await call(verify, { razorpay_order_id: c.body.orderId, razorpay_payment_id: 'pay_1', razorpay_signature: crypto.createHmac('sha256', 'test_secret').update(c.body.orderId + '|pay_1').digest('hex') });
var rec = JSON.parse(mem.get('paid/' + c.body.orderId)), asha = rec.residents[0].pass, kabir = rec.children[0].pass, ravi = rec.dayPasses[0].pass;

await t('every resident, child and day pass gets a pass ID; Airtable gets it with a claim link', async function () {
  [asha, kabir, ravi, rec.residents[1].pass].forEach(function (id) { assert.match(id, /^P-[A-Z0-9]{8}$/); assert.ok(mem.has('pass/' + id)); });
  var row = at.tblWU1a68c8wWp82Q.find(function (r) { return r.fields.fldDrL2qLS1hIEy9V === 'asha@example.com'; });
  assert.equal(row.fields.fldhtxmsEWqG9SorB, asha);
  assert.match(row.fields.fldGurrhDvjI5RNHk, /^https:\/\/mbc\.example\/pass\.html\?c=P-/);
  assert.equal(at.tblytutbQKIa8qDcb[0].fields.fldfswJoEjFSDf46a, kabir);
  assert.match(at.tblHQ4dRMJ5HI8J2Q[0].fields.fldxdffIs1G1TxDQB, /pass\.html\?c=/);
});

await t('QR codes hold no personal data and can\'t be forged', async function () {
  var q = P.qrText(asha);
  assert.equal(P.readQr(q), asha);
  assert.doesNotMatch(q, /asha|Rao/i);
  assert.equal(P.readQr(q.slice(0, -1) + (q.slice(-1) === 'A' ? 'B' : 'A')), '');
  assert.equal(P.readQr('MBC1.' + ravi + '.' + q.split('.')[2]), '');
});

await t('an email with no pass gets the same answer and no email', async function () {
  var n = mails.length, r = await call(sendCode, { email: 'nobody@example.com' });
  assert.equal(r.status, 200); assert.equal(r.body.ok, true); assert.equal(mails.length, n);
  var again = await call(sendCode, { email: 'nobody@example.com' });   /* asking again too soon: same wait as a real pass holder */
  assert.equal(again.status, 429); assert.equal(mails.length, n);
});

await t('the claim link names the pass holder (masked) and sends the code without typing', async function () {
  var token = P.claimToken(asha);
  var g = await get(me, '?c=' + encodeURIComponent(token));
  assert.equal(g.status, 401); assert.equal(g.body.link.name, 'Asha'); assert.equal(g.body.link.masked, 'as•••@e•••.com');
  assert.equal('email' in g.body.link, false);
  var s = await call(sendCode, { claim: token });
  assert.equal(s.status, 200); assert.equal(s.body.masked, 'as•••@e•••.com');
  assert.match(codeFor('asha@example.com'), /^\d{6}$/);
  assert.equal((await call(sendCode, { claim: token })).status, 429);   /* 30 s between codes */
  assert.equal((await call(sendCode, { claim: asha + '.AAAAAAAAAAAAAAAAAAAAAA' })).status, 400);
});

await t('a wrong code fails; the right one logs in, claims the pass and emails the QR once', async function () {
  var token = P.claimToken(asha), code = codeFor('asha@example.com');
  var bad = await call(verifyCode, { claim: token, code: code === '000000' ? '111111' : '000000' });
  assert.equal(bad.status, 401);
  cookie = '';
  var r = await call(verifyCode, { claim: token, code: code });
  assert.equal(r.status, 200); assert.match(cookie, /^mbc_s=/);
  var mine = r.body.me.passes.map(function (p) { return p.id; });
  assert.deepEqual(mine.sort(), [asha, kabir].sort());               /* own pass + the child she's responsible for */
  assert.match(r.body.me.passes[0].qr, /^<svg/);
  assert.equal(r.body.me.orders.length, 0);                          /* not the buyer */
  assert.ok(JSON.parse(mem.get('pass/' + asha)).claimedAt);
  var pm = mails.filter(function (m) { return m.to === 'asha@example.com' && /\(QR code\)/.test(m.subject); });
  assert.equal(pm.length, 1); assert.equal(pm[0].attachments.length, 2); assert.match(pm[0].html, /cid:qr0@mbc/);
  assert.ok(at.tblWU1a68c8wWp82Q.find(function (x) { return x.fields.fldDrL2qLS1hIEy9V === 'asha@example.com'; }).fields.fldYqmUPm0ILxx2pS);
  assert.equal((await call(verifyCode, { claim: token, code: code })).status, 401);   /* a code works once */
  await login('asha@example.com');
  assert.equal(mails.filter(function (m) { return m.to === 'asha@example.com' && /\(QR code\)/.test(m.subject); }).length, 1);
});

await t('five wrong tries locks the code', async function () {
  mem.delete('otp/ravi@example.com');
  await call(sendCode, { email: 'ravi@example.com' });
  var real = codeFor('ravi@example.com'), wrong = real === '000000' ? '111111' : '000000';
  for (var i = 0; i < 5; i++) await call(verifyCode, { email: 'ravi@example.com', code: wrong });
  var r = await call(verifyCode, { email: 'ravi@example.com', code: real });
  assert.equal(r.status, 401); assert.match(r.body.message, /Too many/);
});

await t('the buyer sees the whole order, the child\'s QR, but not the residents\' QR codes', async function () {
  var ck = await login('meera@example.com');
  var r = await get(me, '', ck);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.me.passes.map(function (p) { return p.id; }), [kabir]);
  assert.equal(r.body.me.orders[0].tickets.length, 4);
  assert.equal(r.body.me.whatsapp, true);   /* ticked "WhatsApp updates" at checkout */
  assert.equal(r.body.me.team, false);
});

await t('only the buyer can fix a ticket\'s email; the pass moves to the new address', async function () {
  var ash = await login('asha@example.com');
  assert.equal((await call(update, { order: c.body.orderId, kind: 'resident', i: 1, email: 'dev.rao@example.com', phone: '+91 9820044556' }, ash)).status, 403);
  var mee = await login('meera@example.com');
  assert.equal((await call(update, { order: c.body.orderId, kind: 'resident', i: 1, email: 'ravi@example.com', phone: '+91 9820044556' }, mee)).status, 409);
  var u = await call(update, { order: c.body.orderId, kind: 'resident', i: 1, email: 'dev.rao@example.com', phone: '+91 9820044556' }, mee);
  assert.equal(u.status, 200, JSON.stringify(u.body));
  assert.equal(mem.has('person/dev@example.com'), false);
  assert.ok(mem.has('contact/e:dev.rao@example.com')); assert.equal(mem.has('contact/e:dev@example.com'), false);
  assert.ok(mails.some(function (m) { return m.to === 'dev@example.com' && /changed/.test(m.subject); }));
  var dev = await login('dev.rao@example.com');
  assert.equal((await get(me, '', dev)).body.me.passes[0].name, 'Dev Rao');
});

await t('the team app needs a team email', async function () {
  var ash = await login('asha@example.com');
  assert.equal((await call(scan, { qr: P.qrText(asha), point: 'breakfast', day: '2027-01-19' }, ash)).status, 403);
  assert.equal((await call(scan, { qr: P.qrText(asha), point: 'breakfast', day: '2027-01-19' })).status, 401);
});

await t('breakfast with a meal pass: allowed once a day', async function () {
  var crew = await login('crew@makersasylum.com');
  var s = await call(scan, { qr: P.qrText(asha), point: 'breakfast', day: '2027-01-19' }, crew);
  assert.equal(s.status, 200); assert.equal(s.body.covered, true); assert.equal(s.body.valid, true); assert.equal(s.body.used, null);
  assert.equal((await call(mark, { id: asha, point: 'breakfast', day: '2027-01-19' }, crew)).status, 200);
  var again = await call(scan, { qr: P.qrText(asha), point: 'breakfast', day: '2027-01-19' }, crew);
  assert.equal(again.body.used.by, 'crew@makersasylum.com');
  assert.equal((await call(mark, { id: asha, point: 'breakfast', day: '2027-01-19' }, crew)).status, 409);
  assert.equal((await call(mark, { id: asha, point: 'breakfast', day: '2027-01-20' }, crew)).status, 200);   /* next day is fine */
  var row = at.tblUoPppFfiQMsWe5.find(function (x) { return x.fields.fldutecTeW7KRFB7e === asha + ' · 2027-01-19 · breakfast'; });
  assert.equal(row.fields.fldf6FL7363r3Kn85, 'Meal pass'); assert.equal(row.fields.fldxLDqxaXS2mWEP9, 'Breakfast');
});

await t('no meal pass: pay on the spot, then it\'s marked', async function () {
  var crew = await login('crew@makersasylum.com');
  var s = await call(scan, { code: ravi.toLowerCase().replace('-', ' '), point: 'lunch', day: '2027-01-23' }, crew);   /* typed by hand */
  assert.equal(s.status, 200); assert.equal(s.body.covered, false); assert.equal(s.body.price, 350);
  assert.equal((await call(mark, { id: ravi, point: 'lunch', day: '2027-01-23' }, crew)).status, 402);
  var m = await call(mark, { id: ravi, point: 'lunch', day: '2027-01-23', paid: 'upi' }, crew);
  assert.equal(m.status, 200); assert.deepEqual(m.body.used.paid, { amount: 350, method: 'upi' });
  var row = at.tblUoPppFfiQMsWe5.find(function (x) { return x.fields.fldutecTeW7KRFB7e === ravi + ' · 2027-01-23 · lunch'; });
  assert.equal(row.fields.fldEocU9bpZ9k5wDs, 350); assert.equal(row.fields.fldQ7DtuHZaXpzNjF, 'UPI');
});

await t('a Saturday day pass doesn\'t work on Sunday or in the week', async function () {
  var crew = await login('crew@makersasylum.com');
  var s = await call(scan, { qr: P.qrText(ravi), point: 'entry', day: '2027-01-24' }, crew);
  assert.equal(s.body.valid, false); assert.match(s.body.reason, /isn't for this day/);
  assert.equal((await call(mark, { id: ravi, point: 'am', day: '2027-01-20' }, crew)).status, 422);
  assert.equal((await call(mark, { id: ravi, point: 'entry', day: '2027-01-23' }, crew)).status, 200);
  assert.equal((await call(scan, { qr: 'MBC1.P-AAAAAAAA.AAAAAAAAAAAAAAAA', point: 'entry', day: '2027-01-23' }, crew)).status, 404);
});

await t('founder beds: check-in and check-out once each, 17–25 Jan, only for passes with a bed', async function () {
  /* an adults-only order with a founder bed (an order with anyone under 18 can't have one) */
  var b = await call(createOrder, { buyer: { name: 'Bina Shah', email: 'bina@example.com', phone: '+91 9820055501', state: 'Goa' },
    residents: [{ name: 'Bina Shah', dob: '1985-03-03', email: 'bina@example.com', phone: '+91 9820055501', experiment: 3, experiment2: 4, stay: true }] });
  assert.equal(b.status, 200, JSON.stringify(b.body));
  await call(verify, { razorpay_order_id: b.body.orderId, razorpay_payment_id: 'pay_bed', razorpay_signature: crypto.createHmac('sha256', 'test_secret').update(b.body.orderId + '|pay_bed').digest('hex') });
  var crew = await login('crew@makersasylum.com'), dev = JSON.parse(mem.get('paid/' + b.body.orderId)).residents[0].pass;
  assert.equal((await call(scan, { id: dev, code: dev, point: 'bedin', day: '2027-01-16' }, crew)).status, 422);   /* before the 17th */
  var s = await call(scan, { code: dev, point: 'bedin', day: '2027-01-17' }, crew);
  assert.equal(s.body.valid, true);
  assert.equal((await call(mark, { id: dev, point: 'bedin', day: '2027-01-17' }, crew)).status, 200);
  assert.equal((await call(mark, { id: dev, point: 'bedin', day: '2027-01-20' }, crew)).status, 409);   /* once in the whole event */
  var a = await call(scan, { code: asha, point: 'bedin', day: '2027-01-17' }, crew);
  assert.equal(a.body.valid, false); assert.match(a.body.reason, /No founder bed/);
  var o = await call(scan, { code: dev, point: 'bedout', day: '2027-01-25' }, crew);
  assert.equal(o.body.valid, true); assert.equal(o.body.note, undefined);
  assert.equal((await call(mark, { id: dev, point: 'bedout', day: '2027-01-25' }, crew)).status, 200);
  assert.equal((await call(mark, { id: dev, point: 'bedout', day: '2027-01-25' }, crew)).status, 409);
  var row = at.tblUoPppFfiQMsWe5.filter(function (x) { return x.fields.fldUkRjSDfgZG56vz === dev; });
  assert.deepEqual(row.map(function (x) { return x.fields.fldutecTeW7KRFB7e; }).sort(), [dev + ' · event · bedin', dev + ' · event · bedout']);
  assert.equal(row[0].fields.fld8S5kdzrlWoFXk4, '2027-01-17');
});

await t('studio attendance: once a morning and once an afternoon, only in the two studios the resident booked, 18–22 Jan', async function () {
  var crew = await login('crew@makersasylum.com');
  assert.equal((await call(scan, { code: asha, point: 'studio', day: '2027-01-19' }, crew)).status, 422);   /* no studio picked */
  var wrong = await call(scan, { code: asha, point: 'studio', day: '2027-01-19', exp: 4 }, crew);
  assert.equal(wrong.body.valid, false); assert.match(wrong.body.reason, /Booked for Experiment 01 · Electronics \+ light and Experiment 02/);
  var right = await call(scan, { code: asha, point: 'studio', day: '2027-01-19', exp: 2 }, crew);
  assert.equal(right.body.valid, true); assert.equal(right.body.point.label, 'Studio attendance · Experiment 02 · Textiles + soft circuits');
  assert.equal((await call(mark, { id: asha, point: 'studio', day: '2027-01-19', exp: 2 }, crew)).status, 200);
  assert.equal((await call(mark, { id: asha, point: 'studio', day: '2027-01-19', exp: 2 }, crew)).status, 409);
  assert.equal((await call(mark, { id: asha, point: 'studio', day: '2027-01-19', exp: 1 }, crew)).status, 200, 'the morning studio the same day');
  assert.equal((await call(mark, { id: asha, point: 'studio', day: '2027-01-19', exp: 1 }, crew)).status, 409);
  assert.equal((await call(mark, { id: asha, point: 'studio', day: '2027-01-20', exp: 2 }, crew)).status, 200);
  assert.equal((await call(scan, { code: asha, point: 'studio', day: '2027-01-23', exp: 2 }, crew)).status, 422);   /* Festival day */
  var kid = await call(scan, { code: kabir, point: 'studio', day: '2027-01-19', exp: 2 }, crew);
  assert.equal(kid.body.valid, false);
});

await t('The Festival only on 23–24 Jan; the scanner picks the checkpoint from the clock', async function () {
  var crew = await login('crew@makersasylum.com');
  assert.equal((await call(scan, { code: asha, point: 'entry', day: '2027-01-19' }, crew)).status, 422);
  var { RULES } = await import('../lib/checkin.mjs');
  assert.deepEqual(RULES.pointsOn('2027-01-19').map(function (c) { return c.id; }), ['bedin', 'breakfast', 'am', 'studio', 'lunch', 'pm', 'bedout']);
  assert.deepEqual(RULES.pointsOn('2027-01-17').map(function (c) { return c.id; }), ['bedin', 'bedout']);
  assert.equal(RULES.pointsOn('2027-01-23').some(function (c) { return c.id === 'studio'; }), false);
  var at = function (d, t) { var c = RULES.autoPoint(d, t); return c && c.id; };
  assert.equal(at('2027-01-19', '06:40'), 'am'); assert.equal(at('2027-01-19', '08:15'), 'breakfast'); assert.equal(at('2027-01-19', '08:50'), 'studio');
  assert.equal(at('2027-01-19', '11:00'), 'studio'); assert.equal(at('2027-01-19', '13:30'), 'lunch');
  assert.equal(at('2027-01-19', '16:00'), 'studio'); assert.equal(at('2027-01-19', '19:30'), 'pm');
  assert.equal(at('2027-01-23', '13:30'), 'entry');   /* on Festival days the gate wins */
  assert.equal(at('2027-01-23', '08:00'), 'breakfast'); assert.equal(at('2027-01-19', '03:00'), null);
  assert.equal(at('2027-01-19', '17:45'), 'studio'); assert.equal(at('2027-01-19', '18:40'), 'pm'); assert.equal(at('2027-01-23', '19:00'), 'pm');
  assert.equal(at('2027-01-17', '15:00'), 'bedin'); assert.equal(at('2027-01-25', '10:00'), 'bedout'); assert.equal(at('2027-01-20', '02:00'), null);
  assert.deepEqual(RULES.allDays(), ['2027-01-17', '2027-01-18', '2027-01-19', '2027-01-20', '2027-01-21', '2027-01-22', '2027-01-23', '2027-01-24', '2027-01-25']);
});

await t('test mode: practice marks until 17 Jan or until an admin switches it off; then the clock decides', async function () {
  var mode = await fn('team-mode'), crew = await login('crew@makersasylum.com'), dev = rec.residents[1].pass;
  var g = await get(mode, '', crew); assert.equal(g.body.test, true); assert.equal(g.body.admin, false);
  /* everything marked so far (in December) was practice: kept apart, ticked Test in Airtable */
  assert.ok(mem.has('try/' + asha + '/2027-01-19/breakfast')); assert.equal(mem.has('use/' + asha + '/2027-01-19/breakfast'), false);
  var row = at.tblUoPppFfiQMsWe5.find(function (x) { return x.fields.fldutecTeW7KRFB7e === asha + ' · 2027-01-19 · breakfast'; });
  assert.equal(row.fields.fld6MDFT7CjCsM5Fm, true);
  assert.equal((await call(mode, { test: false }, crew)).status, 403);   /* not an admin */
  process.env.MBC_ADMIN = 'lead@makersasylum.com'; var lead = await login('lead@makersasylum.com');
  var off = await call(mode, { test: false }, lead); assert.equal(off.status, 200); assert.equal(off.body.test, false); assert.equal(off.body.offBy, 'lead@makersasylum.com');
  var s = await call(scan, { code: asha, point: 'breakfast', day: '2027-01-19' }, crew);
  assert.equal(s.status, 422); assert.match(s.body.message, /opens on Sun 17 Jan/);
  assert.equal((await call(mode, { test: true }, lead)).body.test, true);
  assert.equal((await call(scan, { code: asha, point: 'breakfast', day: '2027-01-19' }, crew)).status, 200);
  /* Tue 19 Jan, 8:15 am: live, whatever the switch says */
  globalThis.__MBC_NOW = Date.parse('2027-01-19T08:15:00+05:30');
  g = await get(mode, '', lead); assert.equal(g.body.test, false); assert.equal(g.body.started, true); assert.equal(g.body.admin, false);
  assert.equal((await call(mode, { test: true }, lead)).status, 403);
  s = await call(scan, { code: asha, point: 'breakfast', day: '2027-01-19' }, crew);
  assert.equal(s.status, 200); assert.equal(s.body.practice, false); assert.equal(s.body.used, null);   /* the practice mark doesn't count */
  assert.equal((await call(mark, { id: asha, point: 'breakfast', day: '2027-01-19' }, crew)).status, 200);
  assert.ok(mem.has('use/' + asha + '/2027-01-19/breakfast'));
  s = await call(scan, { code: asha, point: 'lunch', day: '2027-01-19' }, crew); assert.equal(s.status, 422); assert.match(s.body.message, /breakfast time/);
  s = await call(scan, { code: asha, point: 'breakfast', day: '2027-01-20' }, crew); assert.equal(s.status, 422); assert.match(s.body.message, /today/);
  var b = await call(scan, { code: dev, point: 'bedin', day: '2027-01-19' }, crew);   /* a late arrival: beds any time */
  assert.equal(b.status, 200); assert.equal(b.body.used, null);
  globalThis.__MBC_NOW = Date.parse('2027-01-19T08:55:00+05:30');   /* a few minutes after breakfast ends: still OK */
  assert.equal((await call(scan, { code: asha, point: 'breakfast', day: '2027-01-19' }, crew)).status, 200);
  globalThis.__MBC_NOW = Date.parse('2027-01-19T09:05:00+05:30');
  assert.equal((await call(scan, { code: asha, point: 'breakfast', day: '2027-01-19' }, crew)).status, 422);
  delete globalThis.__MBC_NOW;
});

await t('WhatsApp: opt in sends the pass, with a signed QR image link', async function () {
  process.env.WHATSAPP_TOKEN = 'x'; process.env.WHATSAPP_PHONE_ID = '123';
  var ck = await login('asha@example.com');
  var r = await call(optin, { on: true }, ck);
  assert.equal(r.body.on, true); assert.equal(r.body.sent, true);
  var w = was.pop(); assert.equal(w.to, '919820011224'); assert.equal(w.tpl, 'mbc_pass');
  var link = w.comp[0].parameters[0].image.link; assert.match(link, /qr-image\?t=/);
  var img = await qrImage(new Request(link)); assert.equal(img.headers.get('content-type'), 'image/png');
  assert.equal((await qrImage(new Request('https://mbc.example/.netlify/functions/qr-image?t=' + asha + '.AAAAAAAAAAAAAAAAAAAAAA'))).status, 404);
  mem.set('otp/asha@example.com', JSON.stringify({ sends: [] }));
  await call(sendCode, { email: 'asha@example.com' });
  assert.equal(was.pop().tpl, 'mbc_login_code');   /* opted in, so the code goes to WhatsApp too */
  delete process.env.WHATSAPP_TOKEN;
});

console.log('\n' + ok + ' checks passed');
