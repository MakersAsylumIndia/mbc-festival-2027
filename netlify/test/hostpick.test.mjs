/* Studio Experiment hosts' free residency (hostpick.mjs): the pick, the seat, Airtable, the emails,
   the scanner and the lists. Pretend Airtable, email and Blobs; no network. Run: npm test */
import assert from 'node:assert/strict';

var mem = new Map(), mails = [];
globalThis.__MBC_LOCK_WAIT = 1; globalThis.__MBC_RATE = false;
globalThis.__MBC_NOW = new Date('2026-12-28T12:00:00+05:30').getTime();
globalThis.__MBC_STORE = {
  get: async function (k) { return mem.has(k) ? JSON.parse(mem.get(k)) : null; },
  setJSON: async function (k, v) { mem.set(k, JSON.stringify(v)); },
  delete: async function (k) { mem.delete(k); },
  list: async function (o) { return { blobs: [...mem.keys()].filter(function (k) { return k.indexOf(o.prefix) === 0; }).map(function (k) { return { key: k }; }) }; }
};
globalThis.__MBC_MAIL = async function (m) { mails.push(m); await new Promise(function (r) { setTimeout(r, 10); }); };   /* a little slow, like the real thing */
process.env.AIRTABLE_TOKEN = 'pat_FAKE'; process.env.MBC_SECRET = 'test-secret-that-is-long-enough-0123456789';
process.env.MBC_TEAM = 'admin@example.com'; process.env.MBC_ADMIN = 'admin@example.com';

var LIVE = 'tbl3tzBzNBXfmwvGW', RP = 'tblhmn2pxwDCpf51N';
var F = { name: 'fldUXStnAYyc5eeSV', email: 'fldxDN814PVNymK1W', role: 'fldFcDi4ktHJgSmba', status: 'fldyqbmrKw2R3gBsj', exps: 'fldCtMDJyDvcRncp7', attend: 'fldCPuPPWmRNhuNVk' };
/* 1 morning, 2 afternoon (1 seat), 3 morning, 4 both, 5 afternoon, 6 no slot yet */
var EXPS = [['Metal', 'am', 5], ['Clay', 'pm', 1], ['Wood', 'am', 5], ['Print', 'both', 4], ['Code', 'pm', 5], ['Later', '', 5]];
mem.set('config/residencies', JSON.stringify({ list: EXPS.map(function (e, i) { return { n: i + 1, name: e[0], slot: e[1], cap: e[2], cap2: e[2], live: true, rec: 'recL' + (i + 1) }; }) }));
var db = {};
db[LIVE] = EXPS.map(function (e, i) { return { id: 'recL' + (i + 1), fields: { flddc2bKUqAHGfVod: i + 1, fldgnXlT7tFrqQpNo: 'Live', fldChltTYF2rkIUAy: e[0] } }; });
db[RP] = [];
function row(id, name, role, exps) { var f = {}; f[F.name] = name; f[F.email] = name.toLowerCase() + '@example.com'; f[F.role] = role; f[F.status] = 'Active'; f[F.exps] = exps.map(function (n) { return 'recL' + n; }); db[RP].push({ id: id, fields: f }); return f; }
var HOST = 'Studio Experiment host';
var rAm = row('recA', 'Amy', HOST, [1]), rPm = row('recB', 'Pam', HOST, [5]);
row('recC', 'Bo', HOST, [4]); row('recD', 'Two', HOST, [1, 2]); row('recE', 'Nil', HOST, [6]); row('recF', 'Spa', 'Space host', [1]); var rCo = row('recG', 'Coco', HOST, [3]);
var writes = 0;
globalThis.fetch = async function (url, opt) {
  if (url.indexOf('https://api.airtable.com/') !== 0) throw new Error('unexpected fetch ' + url);
  var table = url.split('/')[5].split('?')[0];
  if (!opt || !opt.method || opt.method === 'GET') return new Response(JSON.stringify({ records: JSON.parse(JSON.stringify(db[table] || [])) }), { status: 200 });
  assert.equal(table, RP); writes++;
  return new Response(JSON.stringify({ records: JSON.parse(opt.body).records.map(function (r) {
    var x = db[RP].filter(function (y) { return y.id === r.id; })[0];
    Object.keys(r.fields).forEach(function (k) { if (r.fields[k] === null) delete x.fields[k]; else x.fields[k] = r.fields[k]; }); return x;
  }) }), { status: 200 });
};
var RPS = await import('../lib/rolepasses.mjs'), HP = await import('../lib/hostpick.mjs'), ST = await import('../lib/store.mjs'), ACC = await import('../lib/account.mjs'),
  CHK = await import('../lib/checkin.mjs'), HO = await import('../lib/hosting.mjs'), P = await import('../lib/passes.mjs'), CORE = await import('../lib/core.mjs');
var pickFn = (await import('../functions/pick-residency.mjs')).default;
var ok = 0; async function t(name, f) { await f(); ok++; console.log('ok  ' + name); }
function get(k) { return mem.has(k) ? JSON.parse(mem.get(k)) : null; }
function passOf(n) { return get('pass/' + get('rolepass/' + n + '@example.com').id); }
function mailTo(n) { return mails.filter(function (m) { return m.to === n + '@example.com'; }); }
function alerts() { return [...mem.entries()].filter(function (e) { return /alert/.test(e[0]); }).map(function (e) { return e[1]; }).join('\n'); }
async function seat(n) { return (await ST.sold()).exp[n - 1] || 0; }
async function pick(as, passName, exp) {
  var r = await pickFn(new Request('http://localhost/.netlify/functions/pick-residency', { method: 'POST', headers: { Cookie: P.sessionCookie(as + '@example.com').split(';')[0], 'content-type': 'application/json', origin: 'http://localhost', host: 'localhost' }, body: JSON.stringify({ pass: passOf(passName).id, exp: exp }) }));
  return { status: r.status, body: await r.json() };
}

await t('who can pick, and in which half: the one they don\'t host', async function () {
  await RPS.syncRolePasses();
  assert.deepEqual(HP.freeSlots(passOf('amy')), ['pm']); assert.deepEqual(HP.freeSlots(passOf('pam')), ['am']); assert.deepEqual(HP.freeSlots(passOf('coco')), ['pm']);
  assert.deepEqual(HP.freeSlots(passOf('bo')), [], 'hosts both groups'); assert.deepEqual(HP.freeSlots(passOf('two')), [], 'hosts morning and afternoon');
  assert.deepEqual(HP.freeSlots(passOf('nil')), [], 'their own slot isn\'t set yet'); assert.deepEqual(HP.freeSlots(passOf('spa')), [], 'a space host');
});
await t('the first pass email tells them, only if they can pick; not twice', async function () {
  assert.match(mailTo('amy')[0].text, /attend one other Studio Experiment for free.*by 4 Jan/);
  ['bo', 'two', 'nil', 'spa'].forEach(function (n) { assert.equal(mailTo(n).length, 1); assert.doesNotMatch(mailTo(n)[0].text, /for free, in the half/); });
  var n = mails.length, w = writes; await RPS.syncRolePasses(); assert.equal(mails.length, n); assert.equal(writes, w, 'a second run writes nothing');
});
await t('hosts who already had their pass get one email about it; the switch turns it off', async function () {
  var p = passOf('amy'); delete p.invited; mem.set('pass/' + p.id, JSON.stringify(p));
  var n = mailTo('amy').length; CORE.TICKETS.residency.hostInvite = false; await RPS.syncRolePasses(); assert.equal(mailTo('amy').length, n);
  CORE.TICKETS.residency.hostInvite = true; await RPS.syncRolePasses(); await RPS.syncRolePasses();
  assert.equal(mailTo('amy').length, n + 1); assert.match(mailTo('amy')[n].subject, /Pick your free residency/);
});
await t('three runs at once (Netlify starting a slow one again): one goes ahead, everyone is emailed once', async function () {
  var names = ['amy', 'pam', 'coco']; names.forEach(function (n) { var p = passOf(n); delete p.invited; mem.set('pass/' + p.id, JSON.stringify(p)); });
  var before = names.map(function (n) { return mailTo(n).length; }), first = RPS.syncRolePasses();
  await new Promise(function (r) { setTimeout(r, 5); });
  var all = await Promise.all([first, RPS.syncRolePasses(), RPS.syncRolePasses()]);
  await RPS.syncRolePasses();
  assert.deepEqual(names.map(function (n) { return mailTo(n).length; }), before.map(function (x) { return x + 1; }), JSON.stringify(all));
  assert.ok(!mem.has('lock/rolepasses'), 'the lock is let go');
});
await t('My pass offers the pick to them only', async function () {
  var v = await ACC.view('amy@example.com', false); assert.deepEqual(v.passes[0].freeSlots, ['pm']); assert.ok(v.pick && v.pick.open);
  v = await ACC.view('spa@example.com', false); assert.ok(!v.passes[0].freeSlots); assert.ok(!v.pick);
});
await t('refused: the same half of the day, their own, one with no slot, someone else\'s pass, not logged in as them', async function () {
  assert.equal((await pick('amy', 'amy', 3)).status, 409); assert.equal((await pick('amy', 'amy', 1)).status, 409);
  assert.equal((await pick('amy', 'amy', 6)).status, 422); assert.equal((await pick('amy', 'amy', 99)).status, 422);
  assert.notEqual((await pick('pam', 'amy', 2)).status, 200); assert.equal(await seat(2), 0);
  assert.equal((await pick('spa', 'spa', 2)).status, 409);
});
await t('picked: locked, a real seat taken, emailed, on My pass and in Airtable; no Resident Pass used up', async function () {
  var n = mailTo('amy').length, r = await pick('amy', 'amy', 2); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.slot, 'pm');
  assert.deepEqual(r.body.me.passes[0].free, { name: 'Clay', slot: 'pm' }); assert.ok(!r.body.me.passes[0].freeSlots); assert.ok(!r.body.me.pick);
  assert.equal(await seat(2), 1); assert.equal((await ST.sold()).residents, 0);
  assert.equal(mailTo('amy').length, n + 1); assert.match(mailTo('amy')[n].text, /Afternoons.*Clay/);
  assert.equal((await pick('amy', 'amy', 5)).status, 409, 'locked');
  assert.equal((await pick('coco', 'coco', 2)).status, 409, 'the last seat is gone'); assert.equal(await seat(2), 1);
  await RPS.syncRolePasses(); assert.deepEqual(rAm && db[RP][0].fields[F.attend], ['recL2']); assert.equal(passOf('amy').attend, 2);
  var w = writes; await RPS.syncRolePasses(); assert.equal(writes, w); assert.equal(mailTo('amy').length, n + 1);
});
await t('a two-group residency: counted in the group for their free half', async function () {
  assert.equal((await pick('pam', 'pam', 4)).body.slot, 'am'); var s = await ST.sold(); assert.equal(CORE.seatsTaken(s, 4, 'am'), 1); assert.equal(CORE.seatsTaken(s, 4, 'pm'), 0);
});
await t('the scanner: in at the one they host and the one they attend, nowhere else', async function () {
  var J = CHK.RULES.judge, a = passOf('amy');
  assert.equal(J(a, 'studio', '2027-01-19', 1).valid, true); assert.equal(J(a, 'studio', '2027-01-19', 2).valid, true); assert.match(J(a, 'studio', '2027-01-19', 2).note, /free residency/);
  assert.equal(J(a, 'studio', '2027-01-19', 3).valid, false); assert.equal(J(passOf('pam'), 'studio', '2027-01-19', 4).valid, true);
});
await t('the other host\'s list has them; the all-passes page too', async function () {
  await HO.buildHosting(); var ros = get('config/hosting').rosters;
  assert.deepEqual(ros[2].map(function (x) { return [x.name, x.slot]; }), [['Amy (host pass)', 'pm']]); assert.deepEqual(ros[4].map(function (x) { return [x.name, x.slot]; }), [['Pam (host pass)', 'am']]);
  assert.match(JSON.stringify(await HO.hostView('bo@example.com')), /Pam \(host pass\)/);
  var fn = (await import('../functions/team-passes.mjs')).default, r = await (await fn(new Request('http://x/.netlify/functions/team-passes', { headers: { Cookie: P.sessionCookie('admin@example.com').split(';')[0] } }))).json();
  assert.deepEqual(r.passes.filter(function (x) { return x.name === 'Amy'; })[0].exps, ['Metal', 'Clay (attending)']);
});
await t('the team changes it in Airtable: the seat moves and they\'re told; a clash is refused and flagged once', async function () {
  db[RP][0].fields[F.attend] = ['recL5']; var n = mailTo('amy').length; await RPS.syncRolePasses();
  assert.equal(passOf('amy').attend, 5); assert.equal(await seat(2), 0); assert.equal(await seat(5), 1); assert.match(mailTo('amy')[n].subject, /updated/);
  db[RP][0].fields[F.attend] = ['recL3']; await RPS.syncRolePasses();
  assert.equal(passOf('amy').attend, 5, 'a morning one clashes: kept'); assert.match(alerts() + JSON.stringify(mails), /can't be set/);
});
await t('the team clears it: the seat goes back and they can pick again', async function () {
  delete db[RP][0].fields[F.attend]; await RPS.syncRolePasses();
  assert.ok(!passOf('amy').attend); assert.equal(await seat(5), 0); assert.equal((await pick('amy', 'amy', 2)).status, 200); await RPS.syncRolePasses(); assert.deepEqual(db[RP][0].fields[F.attend], ['recL2']);
});
await t('not a host any more: the seat goes back, Airtable is cleared, the pass stops', async function () {
  db[RP][0].fields[F.status] = 'Not selected'; await RPS.syncRolePasses();
  assert.ok(passOf('amy').void); assert.ok(!passOf('amy').attend); assert.equal(await seat(2), 0); assert.ok(!(db[RP][0].fields[F.attend] || []).length);
  db[RP][0].fields[F.status] = 'Active'; await RPS.syncRolePasses(); assert.ok(!passOf('amy').void); assert.deepEqual(HP.freeSlots(passOf('amy')), ['pm']);
});
await t('after 4 Jan: closed for them, the team still can', async function () {
  globalThis.__MBC_NOW = new Date('2027-01-06T12:00:00+05:30').getTime();
  assert.equal((await pick('amy', 'amy', 2)).status, 409); db[RP][0].fields[F.attend] = ['recL2']; await RPS.syncRolePasses(); assert.equal(passOf('amy').attend, 2);
});
console.log('\n' + ok + ' checks passed');
