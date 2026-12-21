/* Studio Experiment hosts on My pass (hosting.mjs): who signed up, and co-hosts reading the
   proposal. Pretend Blobs; no network. Run: npm test */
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
globalThis.fetch = async function (url) { throw new Error('unexpected fetch ' + url); };
process.env.MBC_SECRET = 'test-secret-that-is-long-enough-0123456789';
function put(k, v) { mem.set(k, JSON.stringify(v)); }

put('config/residencies', { list: [
  { n: 1, name: 'Clay + fire', cap: 10, live: true, slot: 'am', rec: 'recL1', apps: ['recApp1'] },
  { n: 2, name: 'Kinetic machines', cap: 8, live: true, slot: 'pm', rec: 'recL2', apps: ['recApp2'] }] });
put('apply/APP-0000000A', { id: 'APP-0000000A', form: 'apply', email: 'lead@example.com', recordId: 'recApp1', data: { title: 'Clay + fire' }, at: '2026-11-20T08:00:00Z' });
put('apply/APP-0000000B', { id: 'APP-0000000B', form: 'apply', email: 'other@example.com', recordId: 'recApp2', data: { title: 'Kinetic machines' }, at: '2026-11-21T08:00:00Z' });
put('pass/R1', { id: 'R1', kind: 'resident', name: 'Zara Ali', email: 'zara@example.com', phone: '+91 98000 00001', adult: true, expN: 1, expN2: 2 });
put('pass/R2', { id: 'R2', kind: 'resident', name: 'Cancelled Person', email: 'gone@example.com', phone: '+91 98000 00002', adult: true, expN: 1, expN2: 2, void: { at: '2026-12-01' } });
put('pass/R3', { id: 'R3', kind: 'resident', name: 'Amit Teen', email: 'amit@example.com', phone: '+91 98000 00003', adult: false, expN: 1, expN2: 0 });
put('pass/R4', { id: 'R4', kind: 'resident', name: 'Later Person', email: 'later@example.com', phone: '+91 98000 00005', adult: true, expN: 0, expN2: 0, experiment: '', experiment2: '' });   /* Decide later */
put('pass/D1', { id: 'D1', kind: 'day', name: 'Day Visitor', email: 'day@example.com', phone: '+91 98000 00004', day: 'sat' });
function role(email, id, roles, exps) { put('rolepass/' + email, { id: id }); put('pass/' + id, { id: id, kind: 'role', email: email, name: email, roles: roles, exps: exps, days: [] }); }
role('lead@example.com', 'H1', ['Studio Experiment host'], [1]);
role('cohost@example.com', 'H2', ['Studio Experiment host'], [1]);   /* added by hand by the team */
role('other@example.com', 'H3', ['Studio Experiment host'], [2]);
role('vol@example.com', 'V1', ['Volunteer'], []);

var H = await import('../lib/hosting.mjs'), { view } = await import('../lib/account.mjs');
var myForm = (await import('../functions/my-form.mjs')).default, P = await import('../lib/passes.mjs');
var ok = 0;
async function t(name, f) { await f(); ok++; console.log('ok  ' + name); }
async function read(ref, as) {
  var r = await myForm(new Request('http://x/.netlify/functions/my-form?ref=' + ref, { headers: { Cookie: P.sessionCookie(as).split(';')[0] } }));
  return { status: r.status, body: await r.json() };
}

await t('hosts and co-hosts see who signed up: cancelled passes and day passes left out, under-18s marked', async function () {
  assert.equal(await H.buildHosting(), true);
  for (var email of ['lead@example.com', 'cohost@example.com']) {
    var me = await view(email, false), h = me.hosting.list;
    assert.equal(h.length, 1); assert.equal(h[0].n, 1); assert.equal(h[0].cap, 10); assert.equal(h[0].slot, 'am');
    assert.deepEqual(h[0].residents.map(function (x) { return x.name; }), ['Amit Teen', 'Zara Ali']);
    assert.equal(h[0].residents[0].adult, false);
    assert.equal(h[0].residents[1].email, 'zara@example.com');
    assert.ok(h[0].residents.every(function (x) { return !('phone' in x); }), 'hosts never get phone numbers');
    assert.ok(JSON.stringify(me.hosting).indexOf('98000') < 0, 'no phone number anywhere in the host view');
  }
  /* a copy saved before this change still has phone numbers: they're left out too */
  var old = JSON.parse(mem.get('config/hosting')); old.rosters[1][0].phone = '+91 98000 00009'; mem.set('config/hosting', JSON.stringify(old));
  for (var email2 of ['lead@example.com']) {
    assert.ok(JSON.stringify((await view(email2, false)).hosting).indexOf('98000') < 0, 'old copy: still no phone numbers');
    assert.deepEqual(h[0].proposals, ['APP-0000000A']);
  }
  var o = (await view('other@example.com', false)).hosting.list;
  assert.deepEqual(o[0].residents.map(function (x) { return x.name; }), ['Zara Ali']);
  /* residents who haven't picked in that slot yet (Decide later): they may still join */
  assert.equal(h[0].undecided, 1, 'mornings: the Decide later resident'); assert.equal(h[0].pickBy, '2027-01-04');
  assert.equal(o[0].undecided, 2, 'afternoons: the Decide later resident and Amit, who only picked a morning one');
});

await t('no host role, or a stopped pass: no list', async function () {
  assert.equal((await view('vol@example.com', false)).hosting, undefined);
  assert.equal((await view('zara@example.com', false)).hosting, undefined);
  var p = JSON.parse(mem.get('pass/H3')); p.void = { at: '2026-12-05', why: 'role' }; put('pass/H3', p);
  assert.equal((await view('other@example.com', false)).hosting, undefined);
  delete p.void; put('pass/H3', p);
});

await t('a co-host can read the proposal (read only); hosts of other residencies and others can\'t', async function () {
  var r = await read('APP-0000000A', 'cohost@example.com');
  assert.equal(r.status, 200); assert.equal(r.body.shared, true); assert.equal(r.body.open, false);
  assert.equal(r.body.data.title, 'Clay + fire');
  assert.equal((await read('APP-0000000A', 'other@example.com')).status, 404);
  assert.equal((await read('APP-0000000A', 'vol@example.com')).status, 404);
  assert.equal((await read('APP-0000000A', 'zara@example.com')).status, 404);
});

await t('the copy is rebuilt only when it\'s 10 minutes old; a new sign-up shows after that', async function () {
  put('pass/R4', { id: 'R4', kind: 'resident', name: 'New Person', email: 'new@example.com', phone: '+91 98000 00005', adult: true, expN: 1, expN2: 2 });
  assert.equal(await H.refreshHosting(), false);
  assert.equal((await view('lead@example.com', false)).hosting.list[0].residents.length, 2);
  var c = JSON.parse(mem.get('config/hosting')); c.at = new Date(Date.now() - 11 * 60e3).toISOString(); put('config/hosting', c);
  assert.equal(await H.refreshHosting(), true);
  assert.equal((await view('lead@example.com', false)).hosting.list[0].residents.length, 3);
});

await t('a residency in both slots: the host sees two lists, the morning group and the afternoon group', async function () {
  put('config/residencies', { list: [
    { n: 1, name: 'Clay + fire', cap: 10, live: true, slot: 'am', rec: 'recL1', apps: ['recApp1'] },
    { n: 2, name: 'Kinetic machines', cap: 8, live: true, slot: 'pm', rec: 'recL2', apps: ['recApp2'] },
    { n: 3, name: 'Skateboarder automata', cap: 6, live: true, slot: 'both', rec: 'recL3', apps: [] }] });
  put('pass/R7', { id: 'R7', kind: 'resident', name: 'Morning Kid', email: 'm@example.com', adult: true, expN: 3, expN2: 2, experiment: 'x', experiment2: 'y' });
  put('pass/R8', { id: 'R8', kind: 'resident', name: 'Afternoon Kid', email: 'a@example.com', adult: true, expN: 1, expN2: 3, experiment: 'x', experiment2: 'y' });
  role('both@example.com', 'H4', ['Studio Experiment host'], [3]);
  (await import('../lib/store.mjs')).forgetResidencies();
  assert.equal(await H.buildHosting(), true);
  var h = (await view('both@example.com', false)).hosting.list;
  assert.deepEqual(h.map(function (x) { return x.slot + ':' + x.residents.map(function (r) { return r.name; }).join(','); }), ['am:Morning Kid', 'pm:Afternoon Kid']);
  assert.ok(h.every(function (x) { return x.both && x.n === 3 && x.cap === 6; }));
});

console.log('\n' + ok + ' checks passed');
