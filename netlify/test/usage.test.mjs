/* Counting the website's Airtable calls (lib/usage.mjs), the nightly adding up and the admin
   page's numbers. Pretend Airtable and Blobs; no network. Run: npm test */
import assert from 'node:assert/strict';
import fs from 'node:fs';

var mem = new Map(), storeDown = false, stuck = false;
globalThis.__MBC_LOCK_WAIT = 1;
globalThis.__MBC_RATE = false;
globalThis.__MBC_STORE = {
  get: async function (k) { return mem.has(k) ? JSON.parse(mem.get(k)) : null; },
  setJSON: async function (k, v) {
    if (stuck) return new Promise(function () {});
    if (storeDown) throw new Error('store down');
    var s = JSON.stringify(v); await new Promise(function (ok) { setTimeout(ok, 2); }); mem.set(k, s);
  },
  delete: async function (k) { mem.delete(k); },
  list: async function (o) { return { blobs: [...mem.keys()].filter(function (k) { return k.indexOf(o.prefix) === 0; }).map(function (k) { return { key: k }; }) }; }
};
var sent = 0, fail = 0;
globalThis.fetch = async function (url) {
  sent++;
  if (fail) return new Response('{}', { status: fail });
  if (/offset=/.test(url)) return new Response('{"records":[]}', { status: 200 });
  return new Response(JSON.stringify({ records: [{ id: 'recA', fields: {} }], offset: /tblWU1a68c8wWp82Q/.test(url) ? 'p2' : undefined }), { status: 200 });
};
process.env.AIRTABLE_TOKEN = 'pat_FAKE';
process.env.MBC_SECRET = 'test-secret-test-secret-test-secret-1234';
process.env.MBC_TEAM = 'admin@x.org, crew@x.org';
process.env.MBC_ADMIN = 'admin@x.org';

var U = await import('../lib/usage.mjs'), A = await import('../lib/airtable.mjs'), P = await import('../lib/passes.mjs');
var ok = 0, always = function () { return true; };
async function t(name, f) { await f(); ok++; console.log('ok  ' + name); }
var today = U.dayIST(), yday = U.dayIST(Date.now() - 864e5), before = U.dayIST(Date.now() - 2 * 864e5);

await t('nothing counted yet: no days', async function () { assert.deepEqual(await U.usageDays(31), []); });

await t('the day is India\'s: it changes at 18:30 UTC', async function () {
  assert.equal(U.dayIST(Date.UTC(2027, 0, 1, 18, 29)), '2027-01-01');
  assert.equal(U.dayIST(Date.UTC(2027, 0, 1, 18, 30)), '2027-01-02');
});

await t('every request is counted, each page of a long table too, by table and read or write', async function () {
  await A.residentExps();   /* two pages */
  await A.pushFeedback({ action: 'x', rating: 5, date: today });
  await A.uploadAppPhoto('recA', 'host', Buffer.from('x'), 'image/jpeg', 'a.jpg');
  var d = (await U.usageDays(31))[0];
  assert.equal(sent, 4); assert.equal(d.day, today); assert.equal(d.total, 4);
  assert.deepEqual(d.jobs, { website: 4 });
  assert.deepEqual(d.tables, { Residents: { read: 2, write: 0 }, Feedback: { read: 0, write: 1 }, 'Photo uploads': { read: 0, write: 1 } });
});

await t('many at once: none lost', async function () {
  await Promise.all(Array.from({ length: 40 }, function () { return A.residentExps(); }));
  assert.equal((await U.usageDays(1))[0].total, 84);
});

await t('a call Airtable turns down still counts, and still fails as before', async function () {
  fail = 429;
  await assert.rejects(A.residentExps(), /Airtable 429/);
  fail = 0;
  assert.equal((await U.usageDays(1))[0].total, 85);
});

await t('store down: the request goes through, and the count catches up with the next one', async function () {
  storeDown = true; var log = console.error; console.error = function () {};
  assert.equal((await A.residentExps()).length, 0);
  storeDown = false; console.error = log;
  await A.residentExps();
  assert.equal((await U.usageDays(1))[0].total, 89);
});

await t('scheduled jobs are counted under their own name', async function () {
  await import('../functions/stalls.mjs');
  await A.residentExps(); U.countAs('website');
  assert.equal((await U.usageDays(1))[0].jobs.stalls, 2);
  for (var f of ['reconcile', 'role-passes', 'stalls']) {
    assert.ok(fs.readFileSync(new URL('../functions/' + f + '.mjs', import.meta.url), 'utf8').indexOf("countAs('" + f + "')") > 0, f);
    assert.ok(U.JOBS[f], f);
  }
});

await t('at night: finished days become one record each, today is left alone', async function () {
  mem.set('airuse/' + before + '/reconcile/a', '{"tblWU1a68c8wWp82Q:read":5}');
  mem.set('airuse/' + before + '/website/b', '{"tblf9FMuBJCEz8GBc:write":2,"tblNEW:read":1}');
  var was = await U.usageDays(31);
  assert.deepEqual(was.map(function (d) { return [d.day, d.total]; }), [[today, 91], [yday, 0], [before, 8]]);
  await (await import('../functions/usage-rollup.mjs')).default();
  assert.deepEqual(await U.usageDays(31), was, 'the same numbers afterwards');
  assert.ok(mem.has('airday/' + before)); assert.ok(![...mem.keys()].some(function (k) { return k.indexOf('airuse/' + before) === 0; }));
  assert.ok([...mem.keys()].some(function (k) { return k.indexOf('airuse/' + today) === 0; }));
});

await t('adding up stopped half way: left-over parts don\'t change the total', async function () {
  mem.set('airuse/' + before + '/reconcile/a', '{"tblWU1a68c8wWp82Q:read":5}');
  assert.equal((await U.usageDays(31))[2].total, 8);
  await U.rollUp(always);
  assert.equal((await U.usageDays(31))[2].total, 8); assert.ok(!mem.has('airuse/' + before + '/reconcile/a'));
});

await t('the numbers are for admins only', async function () {
  var fn = (await import('../functions/team-usage.mjs')).default;
  async function get(as) { return fn(new Request('http://x/.netlify/functions/team-usage', as ? { headers: { Cookie: P.sessionCookie(as).split(';')[0] } } : {})); }
  assert.equal((await get()).status, 401);
  assert.equal((await get('crew@x.org')).status, 403);
  var r = await get('admin@x.org'), b = await r.json();
  assert.equal(r.status, 200); assert.equal(b.today, today); assert.equal(b.days[0].total, 91); assert.ok(b.jobs.reconcile);
});

await t('no Airtable request goes round the counter', async function () {
  for (var dir of ['../lib/', '../functions/']) for (var f of fs.readdirSync(new URL(dir, import.meta.url))) {
    if (f === 'usage.mjs') continue;
    fs.readFileSync(new URL(dir + f, import.meta.url), 'utf8').split('\n').forEach(function (l) { assert.ok(!/(^|[^\w.])fetch\(.*airtable\.com/.test(l), f + ': ' + l.trim().slice(0, 80)); });
  }
});

await t('store stuck: the request still answers, within 2 seconds', async function () {
  stuck = true; var at = Date.now();
  await A.pushFeedback({ action: 'x', rating: 5, date: today });
  assert.ok(Date.now() - at < 2000);
  stuck = false; at = Date.now();
  await A.pushFeedback({ action: 'x', rating: 5, date: today });
  assert.ok(Date.now() - at < 500, 'the next call isn\'t held up');
  assert.equal((await U.usageDays(1))[0].total, 93, 'and both are counted');
});

console.log(ok + ' checks passed');
