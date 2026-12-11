/* Role passes (rolepasses.mjs): hosts, space hosts, speakers, award nominees and volunteers the
   team selects get a free pass with meals. Pretend Airtable, email and Blobs; no network.
   Run: npm test */
import assert from 'node:assert/strict';

var mem = new Map(), mails = [];
globalThis.__MBC_LOCK_WAIT = 1;
globalThis.__MBC_RATE = false;
globalThis.__MBC_STORE = {
  get: async function (k) { return mem.has(k) ? JSON.parse(mem.get(k)) : null; },
  setJSON: async function (k, v) { mem.set(k, JSON.stringify(v)); },
  delete: async function (k) { mem.delete(k); },
  list: async function (o) { return { blobs: [...mem.keys()].filter(function (k) { return k.indexOf(o.prefix) === 0; }).map(function (k) { return { key: k }; }) }; }
};
globalThis.__MBC_MAIL = async function (m) { mails.push(m); };
process.env.AIRTABLE_TOKEN = 'pat_FAKE';
process.env.MBC_SECRET = 'test-secret-that-is-long-enough-0123456789';

/* the tables, by field ID */
var LIVE = 'tbl3tzBzNBXfmwvGW', APPS = 'tblxCtDMU7mrKcwAq', SPACES = 'tblG1ToKrkIqtA06a', SPK = 'tblpbw7fcmfxcXZCU', SPKAPP = 'tblIOYScBQUuapMCs',
  NOMS = 'tblQGiVOpJ1EexxpN', VOL = 'tblwHNfwhBTw8VwND', RP = 'tblhmn2pxwDCpf51N';
var F = { rpName: 'fldUXStnAYyc5eeSV', rpEmail: 'fldxDN814PVNymK1W', rpRole: 'fldFcDi4ktHJgSmba', rpStatus: 'fldyqbmrKw2R3gBsj', rpKey: 'fldrReoFfaTQAisf7',
  rpPass: 'fldXENThgzHd9Vfsm', rpSent: 'fldvskgBKDFFtEn60', rpDays: 'fldjRzxAMDVmvI4z9', rpExps: 'fldCtMDJyDvcRncp7', rpFor: 'fldgzjgcF6nUcCL8p', rpBy: 'flduav8gERNtmwfHq' };
var db = {};
db[LIVE] = [
  { id: 'recLive1', fields: { flddc2bKUqAHGfVod: 1, fldgnXlT7tFrqQpNo: 'Live', fldChltTYF2rkIUAy: 'Kinetic machines', fld6ZMajA68vEyqtK: ['recApp1'], fldx48ZCpdTEKuW9V: ['recSpace1'] } },
  { id: 'recLive2', fields: { flddc2bKUqAHGfVod: 2, fldgnXlT7tFrqQpNo: 'Draft', fldChltTYF2rkIUAy: 'Paper', fld6ZMajA68vEyqtK: ['recApp2'] } }];
db[APPS] = [
  { id: 'recApp1', fields: { fldnmGvk3GzeN8XpO: 'Meera Host', fldBlC3udQ3bAN5U3: 'Meera@Example.com', fldRlqKqgAO8oLFnf: '+91 98200 00001' } },
  { id: 'recApp2', fields: { fldnmGvk3GzeN8XpO: 'Not Yet', fldBlC3udQ3bAN5U3: 'notyet@example.com' } }];
db[SPACES] = [{ id: 'recSpace1', fields: { fldMUsaGBp5hO7IXi: 'Ravi Space', fldaOp9bR4Zo3mvsS: 'ravi@example.com', fldIo6WueCN814TQG: '+91 98200 00002', fld47hqB7atsM52th: 'Ravi\'s workshop', fldT89QSECRpdj6WR: 'New' } }];
db[SPK] = [
  { id: 'recSpk1', fields: { flddx2xVxWmjEJPuz: 'Live', fldpZL6ZOESat4ULQ: 'Wed 20 Jan', fldUD4DsdGuks7JZW: ['recSA1'], fld7UfOedRQnCSTro: 'Hacking looms' } },
  { id: 'recSpk2', fields: { flddx2xVxWmjEJPuz: 'Live', fldpZL6ZOESat4ULQ: 'Fri 22 Jan', fldUD4DsdGuks7JZW: ['recSA2'] } }];
db[SPKAPP] = [
  { id: 'recSA1', fields: { fldidgziFT559GWyL: 'Zoya Talk', fldr13YYMymVyb8pZ: 'zoya@example.com', fldL6ErMIrt19iM7B: '+91 98200 00003', fld3Ci416wwOBCT8j: 'Looms' } },
  { id: 'recSA2', fields: { fldidgziFT559GWyL: 'Meera Host', fldr13YYMymVyb8pZ: 'meera@example.com', fld3Ci416wwOBCT8j: 'Motors' } }];
db[NOMS] = [
  { id: 'recNom1', fields: { fldJj4CUzOajXeSPT: true, fldcgN3NSIn3x5Dt3: 'No, someone else\'s', fldWGUHmZ2QqWXom7: 'Solar dryer', fldLtRghvAugrndYm: 'Asha Rao', fld5LFBKMVxzUIjjq: 'asha@example.com',
    fldAm54APMx5QNXIV: 'Tomas D\'Souza', fldtgty16PSMRRiwU: 'tomas@example.com', fldaKeBg5fg2qG6l4: '+91 98200 00004' } },
  { id: 'recNom2', fields: { fldJj4CUzOajXeSPT: true, fldcgN3NSIn3x5Dt3: 'Yes, it\'s mine', fldWGUHmZ2QqWXom7: 'Water wheel', fldLtRghvAugrndYm: 'Kabir Own', fld5LFBKMVxzUIjjq: 'kabir@example.com', fldTW91I6dBijIMHS: '+91 98200 00005' } },
  { id: 'recNom3', fields: { fldcgN3NSIn3x5Dt3: 'Yes, it\'s mine', fldWGUHmZ2QqWXom7: 'Not shown', fldLtRghvAugrndYm: 'Nope', fld5LFBKMVxzUIjjq: 'nope@example.com' } }];
db[VOL] = [
  { id: 'recVol1', fields: { fldNmGX9s24ji8H9c: 'Confirmed', fldDWFOyYuc7luPYV: 'Vik Volunteer', fldHqoMyFRAHUW9dD: 'vik@example.com', fldnK7uWUKl6boqbg: '+91 98200 00006' } },
  { id: 'recVol2', fields: { fldNmGX9s24ji8H9c: 'New', fldDWFOyYuc7luPYV: 'Later', fldHqoMyFRAHUW9dD: 'later@example.com' } }];
var team1 = {}; team1[F.rpName] = 'Co Host'; team1[F.rpEmail] = 'cohost@example.com'; team1[F.rpRole] = 'Studio Experiment host'; team1[F.rpStatus] = 'Active'; team1[F.rpExps] = ['recLive1'];
var team2 = {}; team2[F.rpName] = 'No Role Yet'; team2[F.rpEmail] = 'norole@example.com'; team2[F.rpStatus] = 'Active';
db[RP] = [{ id: 'recTeam1', fields: team1 }, { id: 'recTeam2', fields: team2 }];
var writes = 0, down = false;
globalThis.fetch = async function (url, opt) {
  if (url.indexOf('https://api.airtable.com/') !== 0) throw new Error('unexpected fetch ' + url);
  if (down) return new Response('{}', { status: 503 });
  var table = url.split('/')[5].split('?')[0];
  if (!opt || !opt.method || opt.method === 'GET') return new Response(JSON.stringify({ records: (db[table] || []).map(function (r) { return { id: r.id, fields: JSON.parse(JSON.stringify(r.fields)) }; }) }), { status: 200 });
  var body = JSON.parse(opt.body); writes++;
  assert.equal(table, RP, 'the sync only writes to Role passes');
  return new Response(JSON.stringify({ records: body.records.map(function (r) {
    var x;
    if (opt.method === 'POST') { x = { id: 'recRP' + db[RP].length, fields: {} }; db[RP].push(x); }
    else x = db[RP].filter(function (y) { return y.id === r.id; })[0];
    Object.keys(r.fields).forEach(function (k) { if (r.fields[k] === null) delete x.fields[k]; else x.fields[k] = r.fields[k]; });
    return x;
  }) }), { status: 200 });
};

var RPS = await import('../lib/rolepasses.mjs'), CHK = await import('../lib/checkin.mjs'), ACC = await import('../lib/account.mjs');
var notify = await import('../lib/notify.mjs');
var ok = 0;
async function t(name, f) { await f(); ok++; console.log('ok  ' + name); }
function rp(key) { return db[RP].filter(function (r) { return r.fields[F.rpKey] === key; })[0]; }
function passOf(email) { var l = mem.has('rolepass/' + email) && JSON.parse(mem.get('rolepass/' + email)); return l && JSON.parse(mem.get('pass/' + l.id)); }
function mailTo(email) { return mails.filter(function (m) { return m.to === email; }); }
var meera;

await t('days: hosts and volunteers the whole week; a speaker their talk day + both Festival days; nominees both Festival days', async function () {
  assert.equal(RPS.talkDate('Wed 20 Jan'), '2027-01-20'); assert.equal(RPS.talkDate(''), '');
  assert.deepEqual(RPS.daysOf({ role: 'Speaker', talkDay: 'Wed 20 Jan' }), ['2027-01-20', '2027-01-23', '2027-01-24']);
  assert.deepEqual(RPS.daysOf({ role: 'Speaker', talkDay: 'Sat 23 Jan' }), ['2027-01-23', '2027-01-24']);
  assert.deepEqual(RPS.daysOf({ role: 'Award nominee' }), ['2027-01-23', '2027-01-24']);
  assert.equal(RPS.daysOf({ role: 'Volunteer' }).length, 7); assert.equal(RPS.daysOf({ role: 'Space host' }).length, 7);
  assert.deepEqual(RPS.daysOf({ role: '' }), []);
  assert.equal(notify.niceDays(RPS.daysOf({ role: 'Volunteer' })), 'Mon 18 to Sun 24 Jan');
  assert.equal(notify.niceDays(['2027-01-20', '2027-01-23', '2027-01-24']), 'Wed 20, Sat 23, Sun 24 Jan');
  assert.equal(notify.niceDays(['2027-01-23', '2027-01-24']), 'Sat 23 + Sun 24 Jan');
});

await t('the people the team selected get a row each, and one pass per email (meals for volunteers only), emailed', async function () {
  var done = await RPS.syncRolePasses();
  assert.equal(done.added, 7, JSON.stringify(done));   /* host, space host, 2 speakers, 2 nominees, 1 volunteer */
  assert.ok(!rp('host/recLive2/recApp2'), 'a Draft Studio Experiment: nobody yet');
  assert.ok(!rp('nominee/recNom3'), 'a nomination not shown: nobody');
  assert.ok(!rp('volunteer/recVol2'), 'a volunteer not confirmed: nobody');
  var h = rp('host/recLive1/recApp1').fields;
  assert.equal(h[F.rpRole], 'Studio Experiment host'); assert.equal(h[F.rpStatus], 'Active'); assert.equal(h[F.rpBy], 'Website');
  assert.equal(h[F.rpFor], 'Kinetic machines'); assert.equal(h[F.rpDays], 'Mon 18 to Sun 24 Jan'); assert.deepEqual(h[F.rpExps], ['recLive1']);
  assert.equal(rp('space/recLive1/recSpace1').fields[F.rpFor], 'Ravi\'s workshop, for Kinetic machines');
  assert.equal(rp('speaker/recSpk1/recSA1').fields[F.rpFor], 'Hacking looms');
  assert.equal(rp('nominee/recNom1').fields[F.rpEmail], 'tomas@example.com', 'someone else\'s project: the maker, not the nominator');
  assert.equal(rp('nominee/recNom2').fields[F.rpEmail], 'kabir@example.com', 'their own project: the nominator');
  meera = passOf('meera@example.com');
  assert.equal(meera.kind, 'role'); assert.equal(meera.meal, false, 'hosts and speakers: no meal pass');
  assert.equal(passOf('vik@example.com').meal, true, 'volunteers: a meal pass'); assert.equal(meera.stay, false);
  assert.deepEqual(meera.roles, ['Studio Experiment host', 'Speaker'], 'one pass carries every role');
  assert.equal(meera.days.length, 7); assert.deepEqual(meera.exps, [1]);
  assert.deepEqual(passOf('zoya@example.com').days, ['2027-01-20', '2027-01-23', '2027-01-24']);
  assert.deepEqual(passOf('tomas@example.com').days, ['2027-01-23', '2027-01-24']);
  assert.deepEqual(passOf('cohost@example.com').exps, [1], 'a row the team added works the same');
  assert.ok(!passOf('norole@example.com'), 'a team row without a role: no pass yet');
  assert.ok(!passOf('asha@example.com'), 'the nominator of someone else\'s project gets nothing');
  assert.deepEqual(JSON.parse(mem.get('person/meera@example.com')).passes, [meera.id], 'shows on My pass');
  assert.equal(mails.length, 7);
  var m = mailTo('meera@example.com')[0];
  assert.match(m.subject, /Studio Experiment host \+ Speaker/); assert.match(m.text, /Days: Mon 18 to Sun 24 Jan/); assert.match(m.text, /Meals: not included/); assert.doesNotMatch(m.text, /breakfast \+ lunch/);
  assert.match(mailTo('vik@example.com')[0].text, /Meals: breakfast \+ lunch/);
  assert.equal(m.attachments[0].filename, meera.id + '.png');
  assert.equal(h[F.rpPass], meera.id); assert.ok(h[F.rpSent]);
  assert.equal(db[RP][0].fields[F.rpPass], passOf('cohost@example.com').id);
});

await t('nothing changed: nothing written, nobody emailed again', async function () {
  var w = writes, n = mails.length, done = await RPS.syncRolePasses();
  assert.equal(writes, w, JSON.stringify(done)); assert.equal(mails.length, n);
  assert.deepEqual(done, { added: 0, changed: 0, passes: 0, emailed: 0, stopped: 0 });
});

await t('the scanner: meals and activities on the pass\'s days only; studio attendance only at the studio they host', async function () {
  var J = CHK.RULES.judge, z = passOf('zoya@example.com');
  var r = J(meera, 'studio', '2027-01-19', 1); assert.equal(r.valid, true);
  r = J(meera, 'studio', '2027-01-19', 2); assert.equal(r.valid, false);
  r = J(meera, 'lunch', '2027-01-19'); assert.equal(r.valid, true); assert.equal(r.covered, false, 'no meal pass: pays at the counter');
  r = J(passOf('vik@example.com'), 'lunch', '2027-01-19'); assert.equal(r.valid, true); assert.equal(r.covered, true);
  r = J(z, 'lunch', '2027-01-19'); assert.equal(r.valid, false); assert.equal(r.reason, 'Not valid on this day.');
  r = J(z, 'lunch', '2027-01-20'); assert.equal(r.valid, true); assert.equal(r.covered, false);
  r = J(z, 'entry', '2027-01-23'); assert.equal(r.valid, true); assert.equal(r.note, 'Speaker: free pass.');
  r = J(z, 'studio', '2027-01-20', 1); assert.equal(r.valid, false);
  r = J(z, 'bedin', '2027-01-20'); assert.equal(r.valid, false, 'no founder bed');
  assert.equal(notify.label(z), 'Speaker · Wed 20, Sat 23, Sun 24 Jan');
});

await t('My pass shows the role, the days and the QR code', async function () {
  var v = await ACC.view('meera@example.com');
  assert.equal(v.passes.length, 1);
  var c = v.passes[0];
  assert.equal(c.kind, 'role'); assert.deepEqual(c.roles, ['Studio Experiment host', 'Speaker']); assert.equal(c.daysText, 'Mon 18 to Sun 24 Jan');
  assert.match(c.qr, /^<svg/); assert.equal(c.meal, false);
});

await t('unselected (the Studio Experiment goes back to Draft): rows "Not selected", a pass with no role left stops, Meera keeps her speaker days', async function () {
  db[LIVE][0].fields.fldgnXlT7tFrqQpNo = 'Draft';
  var n = mails.length, done = await RPS.syncRolePasses();
  assert.equal(rp('host/recLive1/recApp1').fields[F.rpStatus], 'Not selected');
  assert.equal(rp('space/recLive1/recSpace1').fields[F.rpStatus], 'Not selected');
  assert.ok(passOf('ravi@example.com').void, 'Ravi has no role left');
  var m = passOf('meera@example.com');
  assert.ok(!m.void); assert.deepEqual(m.roles, ['Speaker']); assert.deepEqual(m.days, ['2027-01-22', '2027-01-23', '2027-01-24']);
  assert.equal(mails.length, n, 'no email for losing a role'); assert.equal(done.stopped, 1);
  assert.equal((await CHK.check(passOf('ravi@example.com').id, 'entry', '2027-01-23')).cancelled, true);
});

await t('selected again: back to Active, the same pass works again (no second email for the same role)', async function () {
  db[LIVE][0].fields.fldgnXlT7tFrqQpNo = 'Live';
  var n = mails.length, ravi = passOf('ravi@example.com').id;
  await RPS.syncRolePasses();
  assert.equal(rp('space/recLive1/recSpace1').fields[F.rpStatus], 'Active');
  assert.equal(passOf('ravi@example.com').id, ravi); assert.ok(!passOf('ravi@example.com').void);
  assert.deepEqual(passOf('meera@example.com').roles, ['Studio Experiment host', 'Speaker']);
  assert.equal(mails.length, n);
});

await t('a new role later: the pass gets it, with an email saying so', async function () {
  db[VOL].push({ id: 'recVol3', fields: { fldNmGX9s24ji8H9c: 'Confirmed', fldDWFOyYuc7luPYV: 'Zoya Talk', fldHqoMyFRAHUW9dD: 'Zoya@example.com' } });
  await RPS.syncRolePasses();
  var z = passOf('zoya@example.com');
  assert.deepEqual(z.roles, ['Speaker', 'Volunteer']); assert.equal(z.days.length, 7); assert.equal(z.meal, true, 'now a volunteer: a meal pass');
  var m = mails[mails.length - 1];
  assert.equal(m.to, 'zoya@example.com'); assert.match(m.subject, /updated/); assert.match(m.text, /now also covers your role as Volunteer/);
});

await t('Cancelled by the team: the pass stops, and the website never turns it back on', async function () {
  rp('nominee/recNom2').fields[F.rpStatus] = 'Cancelled';
  await RPS.syncRolePasses(); await RPS.syncRolePasses();
  assert.equal(rp('nominee/recNom2').fields[F.rpStatus], 'Cancelled');
  assert.ok(passOf('kabir@example.com').void);
  assert.match((await CHK.check(passOf('kabir@example.com').id, 'entry', '2027-01-23')).reason, /cancelled on .*It doesn’t work any more\.$/);
  assert.doesNotMatch((await CHK.check(passOf('kabir@example.com').id, 'entry', '2027-01-23')).reason, /refunded/);
});

await t('a table that can\'t be read: nothing changes (nobody loses a pass over a hiccup)', async function () {
  down = true;
  await assert.rejects(RPS.syncRolePasses());
  down = false;
  assert.ok(!passOf('meera@example.com').void); assert.equal(rp('host/recLive1/recApp1').fields[F.rpStatus], 'Active');
});

await t('co-hosts named on the proposal get a host pass each, for that Studio Experiment', async function () {
  db[APPS][0].fields.fldksj59IF0Hjlave = 'Sara Dias · Sara@Example.com · +91 98200 00009\nLinks: https://sara.example.in\nAbout: Textiles.\n\nNo Email Here';
  await RPS.syncRolePasses();
  var row = rp('cohost/recLive1/recApp1/sara@example.com');
  assert.equal(row.fields[F.rpRole], 'Studio Experiment host'); assert.equal(row.fields[F.rpName], 'Sara Dias'); assert.equal(row.fields[F.rpStatus], 'Active');
  var s = passOf('sara@example.com');
  assert.deepEqual(s.roles, ['Studio Experiment host']); assert.deepEqual(s.exps, [1]); assert.equal(s.days.length, 7); assert.equal(s.meal, false);
  assert.equal(CHK.RULES.judge(s, 'studio', '2027-01-19', 1).valid, true);
  assert.equal(mailTo('sara@example.com').length, 1);
  /* taken off the proposal: "Not selected", and the pass stops */
  db[APPS][0].fields.fldksj59IF0Hjlave = '';
  await RPS.syncRolePasses();
  assert.equal(rp('cohost/recLive1/recApp1/sara@example.com').fields[F.rpStatus], 'Not selected'); assert.ok(passOf('sara@example.com').void);
});

await t('free passes from the team page: admins only; the days, meals and founder bed picked; the bed counted; stopping it frees the bed', async function () {
  process.env.MBC_TEAM = 'admin@example.com, staff@example.com'; process.env.MBC_ADMIN = 'admin@example.com';
  var P = await import('../lib/passes.mjs'), ST = await import('../lib/store.mjs'), FP = await import('../lib/freepass.mjs');
  var fn = (await import('../functions/team-free-passes.mjs')).default;
  async function call(as, body) {
    var r = await fn(new Request('http://x/.netlify/functions/team-free-passes', body ? { method: 'POST', headers: { Cookie: P.sessionCookie(as).split(';')[0], 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { headers: { Cookie: P.sessionCookie(as).split(';')[0] } }));
    return { status: r.status, body: await r.json() };
  }
  var give = { action: 'save', name: 'Priya Guest', email: 'Priya@Example.com', phone: '+91 98200 00010', days: FP.PRESETS.festival, meal: true, stay: true, note: 'Partner' };
  assert.equal((await call('staff@example.com')).status, 403, 'team, not admin');
  assert.equal((await call('staff@example.com', give)).status, 403);
  assert.equal((await call('admin@example.com', Object.assign({}, give, { days: [] }))).status, 422, 'at least one day');
  var bedsBefore = (await ST.sold()).beds || 0;
  var r = await call('admin@example.com', give);
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.synced, true);
  assert.equal((await ST.sold()).beds, bedsBefore + 1, 'the founder bed is counted');
  var row = rp('guest/priya@example.com');
  assert.equal(row.fields[F.rpRole], 'Guest'); assert.equal(row.fields[F.rpFor], 'Partner'); assert.equal(row.fields[F.rpBy], 'Website');
  var p = passOf('priya@example.com');
  assert.deepEqual(p.roles, ['Guest']); assert.deepEqual(p.days, ['2027-01-23', '2027-01-24']); assert.equal(p.meal, true); assert.equal(p.stay, true);
  var J = CHK.RULES.judge;
  assert.equal(J(p, 'entry', '2027-01-23').valid, true); assert.equal(J(p, 'lunch', '2027-01-19').valid, false, 'not one of their days');
  assert.equal(J(p, 'lunch', '2027-01-24').covered, true); assert.equal(J(p, 'bedin', '2027-01-17').valid, true);
  assert.equal(mailTo('priya@example.com').length, 1);
  assert.equal(r.body.list[0].email, 'priya@example.com'); assert.equal(r.body.list[0].pass.id, p.id);
  /* changed: all 7 days, no bed (the bed goes back) */
  r = await call('admin@example.com', Object.assign({}, give, { days: FP.PRESETS.all, stay: false }));
  assert.equal(r.status, 200); assert.equal(passOf('priya@example.com').days.length, 7); assert.equal(passOf('priya@example.com').stay, false);
  assert.equal((await ST.sold()).beds, bedsBefore);
  /* the last bed can't be given away */
  var cap = (await import('../lib/core.mjs')).TICKETS.addons[1].bedsLeft;
  mem.set('sold', JSON.stringify({ beds: cap }));
  r = await call('admin@example.com', Object.assign({}, give, { email: 'late@example.com', stay: true }));
  assert.equal(r.status, 409); assert.match(r.body.message, /founder beds are all taken/);
  mem.delete('sold');
  /* stopped: the Guest row is "Not selected" and the pass stops */
  r = await call('admin@example.com', { action: 'stop', email: 'priya@example.com' });
  assert.equal(r.status, 200); assert.equal(rp('guest/priya@example.com').fields[F.rpStatus], 'Not selected'); assert.ok(passOf('priya@example.com').void);
  assert.equal(r.body.list[0].active, false);
});

await t('Maker Market stalls: a Paid stall gives the contact person and their helper a free pass for the stall days', async function () {
  var MKT = 'tblOj5E0vJRt6Vfax', M = { status: 'fldqOUpUUUpw0R2ms', name: 'fldmE8CE5qIIWYHu1', email: 'fldERjipdiBbraVZ7', phone: 'fldfpUuuINsxYfQBh', stallName: 'fldkpkRYpk92vAAu4', days: 'fldtvgnNT5OlOYBhZ',
    hName: 'fldObO2LWFReuSZgW', hEmail: 'fldrtPkMLHpv55F5H', hPhone: 'fldvfyfJ6l3GOnVCK' };
  function stall(id, o) { var f = {}; Object.keys(o).forEach(function (k) { f[M[k]] = o[k]; }); return { id: id, fields: f }; }
  db[MKT] = [
    stall('recStall1', { status: 'Paid', name: 'Sana Seller', email: 'Sana@Example.com', phone: '+91 98200 00011', stallName: 'Sana Prints', days: 'Sat 23 Jan', hName: 'Hari Helper', hEmail: 'hari@example.com', hPhone: '+91 98200 00012' }),
    stall('recStall2', { status: 'Paid', name: 'Solo Maker', email: 'solo@example.com', stallName: 'Solo Lamps', days: 'Both days', hName: 'Same Person', hEmail: 'SOLO@example.com' }),
    stall('recStall3', { status: 'Approved', name: 'Not Paid', email: 'unpaid@example.com', stallName: 'Later', days: 'Both days', hEmail: 'unpaidhelper@example.com' }),
    stall('recStall4', { status: 'Approved-Free', name: 'Free Maker', email: 'freemaker@example.com', stallName: 'Free Lamps', days: 'Sun 24 Jan', hName: 'Free Helper', hEmail: 'freehelper@example.com' })];
  assert.deepEqual(RPS.daysOf({ role: 'Stall holder', stallDays: 'Sun 24 Jan' }), ['2027-01-24']);
  assert.deepEqual(RPS.daysOf({ role: 'Stall holder' }), ['2027-01-23', '2027-01-24'], 'a row the team added by hand: both Festival days');
  await RPS.syncRolePasses();
  var a = passOf('sana@example.com'), h = passOf('hari@example.com');
  assert.deepEqual(a.roles, ['Stall holder']); assert.deepEqual(a.days, ['2027-01-23']); assert.equal(a.meal, false);
  assert.deepEqual(h.roles, ['Stall holder']); assert.deepEqual(h.days, ['2027-01-23']); assert.equal(h.name, 'Hari Helper');
  assert.equal(rp('stallhelp/recStall1').fields[F.rpFor], 'Helper at Sana Prints'); assert.equal(rp('stall/recStall1').fields[F.rpFor], 'Sana Prints');
  assert.equal(mailTo('sana@example.com').length, 1); assert.equal(mailTo('hari@example.com').length, 1);
  assert.deepEqual(passOf('solo@example.com').days, ['2027-01-23', '2027-01-24']);
  assert.equal(rp('stallhelp/recStall2'), undefined, 'a helper with the owner\'s own email: one pass only');
  assert.ok(!passOf('unpaid@example.com')); assert.ok(!passOf('unpaidhelper@example.com'), 'not until it\'s Paid');
  assert.deepEqual(passOf('freemaker@example.com').days, ['2027-01-24'], 'Approved-Free: a pass too'); assert.deepEqual(passOf('freehelper@example.com').roles, ['Stall holder']);
  var J = CHK.RULES.judge;
  assert.equal(J(h, 'entry', '2027-01-23').valid, true); assert.equal(J(h, 'entry', '2027-01-24').valid, false, 'only the stall\'s day');
  /* the stall is no longer Paid (say, refunded): both passes stop */
  db[MKT][0].fields[M.status] = 'Refunded';
  await RPS.syncRolePasses();
  assert.ok(passOf('sana@example.com').void); assert.ok(passOf('hari@example.com').void);
});

await t('all passes page: admins only; bought and given passes, one row each, with roles and status', async function () {
  process.env.MBC_TEAM = 'admin@example.com, staff@example.com'; process.env.MBC_ADMIN = 'admin@example.com';
  var P = await import('../lib/passes.mjs'), ST = await import('../lib/store.mjs');
  var fn = (await import('../functions/team-passes.mjs')).default;
  async function call(as) { var r = await fn(new Request('http://x/.netlify/functions/team-passes', { headers: { Cookie: P.sessionCookie(as).split(';')[0] } })); return { status: r.status, body: await r.json() }; }
  await ST.setJSON('pass/P-BUY00001', { id: 'P-BUY00001', kind: 'resident', name: 'Bought Resident', email: 'b@example.com', experiment: 'Experiment 02', experiment2: '', meal: true, orderId: 'o1', ref: 'MBC-AAAAA', test: false, claimedAt: null });
  await ST.setJSON('pass/P-BUY00002', { id: 'P-BUY00002', kind: 'day', name: 'Cancelled Day', day: 'sat', orderId: 'o2', ref: 'MBC-BBBBB', test: true, claimedAt: null, void: { at: 'x', reason: 'cancelled' } });
  assert.equal((await call('staff@example.com')).status, 403, 'team, not admin');
  var r = await call('admin@example.com'); assert.equal(r.status, 200);
  var by = {}; r.body.passes.forEach(function (x) { by[x.id] = x; });
  assert.deepEqual(by['P-BUY00001'].roles, ['Resident']); assert.equal(by['P-BUY00001'].status, 'active'); assert.deepEqual(by['P-BUY00001'].exps, ['Experiment 02']); assert.equal(by['P-BUY00001'].days.length, 7);
  assert.equal(by['P-BUY00002'].status, 'cancelled'); assert.equal(by['P-BUY00002'].test, true); assert.deepEqual(by['P-BUY00002'].days, ['2027-01-23']);
  var role = r.body.passes.filter(function (x) { return x.kind === 'role'; });
  assert.ok(role.length > 0, 'role passes are listed too');
  assert.ok(role.some(function (x) { return x.roles.indexOf('Guest') >= 0; }), 'the free pass given above');
  assert.ok(role.some(function (x) { return x.status === 'stopped'; }), 'a role pass whose roles were taken away shows as stopped');
  assert.ok(r.body.passes.every(function (x) { return Array.isArray(x.roles) && x.roles.length; }));
});

console.log('\n' + ok + ' checks passed');
