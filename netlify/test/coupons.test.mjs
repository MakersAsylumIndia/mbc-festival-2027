/* Coupons: the Airtable table "Coupons" → the codes the website accepts (lib/coupons.mjs),
   and "Times used" / "Used on order" written back. Pretend Airtable and Blobs; no network. Run: npm test */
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
/* field IDs of "Coupons" */
var F = { code: 'fldD2okjahpCFjMgf', label: 'fldNdj2LcrOFUJQcg', pct: 'fld669PyxAkfTcO4Y', active: 'fld9Z7zqlwqOBuJpQ', single: 'fldGc4YJuTE8rg6le', usedOn: 'fldPAwWRsOVax2GKQ', times: 'fld3tW5tSjOZ4G5LU' };
var n = 0;
function row(f) { n++; return { id: 'recCPN' + String(n).padStart(11, '0'), createdTime: new Date(Date.UTC(2026, 11, n)).toISOString(), fields: Object.assign({ [F.active]: true }, f) }; }
var rows = [], down = false, patches = [];
globalThis.fetch = async function (url, opt) {
  if (url.indexOf('https://api.airtable.com/v0/appluoInSWbZ7x3uS/tbl1GO5kfBDOrdG0E') !== 0) throw new Error('unexpected fetch ' + url);
  if (down) return new Response('{}', { status: 503 });
  if (opt && opt.method === 'PATCH') {
    var b = JSON.parse(opt.body); patches = patches.concat(b.records);
    b.records.forEach(function (r) { var x = rows.find(function (y) { return y.id === r.id; }); Object.assign(x.fields, r.fields); });
    return new Response(JSON.stringify({ records: b.records }), { status: 200 });
  }
  return new Response(JSON.stringify({ records: rows }), { status: 200 });
};
process.env.AIRTABLE_TOKEN = 'pat_FAKE';

var C = await import('../lib/coupons.mjs');
var { couponUseKey } = await import('../lib/core.mjs');

var ok = 0;
async function t(name, f) { await f(); ok++; console.log('ok  ' + name); }
function fresh() { mem.delete('config/coupons'); }

await t('no codes yet: nothing works', async function () {
  assert.equal(await C.findCoupon('ANY'), null);
});

await t('active rows with a code and 1-100% off work; upper or lower case; the older row wins', async function () {
  rows = [row({ [F.code]: 'school33', [F.label]: 'Schools · 33% off', [F.pct]: 33 }), row({ [F.code]: 'PARTNER25', [F.pct]: 25 }),
    row({ [F.code]: 'OFF', [F.pct]: 50, [F.active]: false }), row({ [F.code]: 'ZERO', [F.pct]: 0 }), row({ [F.code]: 'BIG', [F.pct]: 150 }),
    row({ [F.code]: 'has space', [F.pct]: 10 }), row({ [F.code]: 'SCHOOL33', [F.pct]: 90 })];
  fresh();
  var c = await C.findCoupon(' School33 ');
  assert.deepEqual(c, { code: 'SCHOOL33', pct: 33, label: 'Schools · 33% off', single: false, used: '', on: 'residents' });
  assert.equal((await C.findCoupon('partner25')).label, 'PARTNER25 · 25% off', 'no label: the code and the percentage');
  for (var bad of ['OFF', 'ZERO', 'BIG', 'HAS SPACE', '']) assert.equal(await C.findCoupon(bad), null, bad);
});

await t('a new row reaches the website within a minute; unticking Active stops it', async function () {
  rows.push(row({ [F.code]: 'NEWCODE', [F.pct]: 10 }));
  assert.equal(await C.findCoupon('NEWCODE'), null, 'the saved copy is still fresh');
  var c = JSON.parse(mem.get('config/coupons')); c.at -= 61e3; mem.set('config/coupons', JSON.stringify(c));
  assert.equal((await C.findCoupon('NEWCODE')).pct, 10);
  rows[rows.length - 1].fields[F.active] = false;
  await C.refreshCoupons();
  assert.equal(await C.findCoupon('NEWCODE'), null);
});

await t('"Times used" counts the paid orders with the code; single use: "Used on order", then it\'s used', async function () {
  rows = [row({ [F.code]: 'SHARED', [F.pct]: 25 }), row({ [F.code]: 'ONEOFF', [F.pct]: 100, [F.single]: true })];
  fresh();
  assert.equal((await C.findCoupon('ONEOFF')).used, '');
  mem.set(couponUseKey('SHARED', 'order_A'), JSON.stringify({ ref: 'MBC-AAAAA' }));
  mem.set(couponUseKey('SHARED', 'order_B'), JSON.stringify({ ref: 'MBC-BBBBB' }));
  mem.set(couponUseKey('ONEOFF', 'order_C'), JSON.stringify({ ref: 'MBC-CCCCC' }));
  assert.equal((await C.findCoupon('ONEOFF')).used, 'MBC-CCCCC', 'used as soon as the order is paid');
  assert.equal((await C.findCoupon('SHARED')).used, '');
  patches = [];
  await C.refreshCoupons();
  assert.equal(rows[0].fields[F.times], 2); assert.equal(rows[0].fields[F.usedOn], undefined);
  assert.equal(rows[1].fields[F.times], 1); assert.equal(rows[1].fields[F.usedOn], 'MBC-CCCCC');
  patches = [];
  await C.refreshCoupons();
  assert.equal(patches.length, 0, 'nothing written when nothing changed');
});

await t('Airtable down: the last copy keeps working', async function () {
  var c = JSON.parse(mem.get('config/coupons')); c.at -= 61e3; mem.set('config/coupons', JSON.stringify(c));
  down = true;
  assert.equal((await C.findCoupon('SHARED')).pct, 25);
  await assert.rejects(C.refreshCoupons());
  down = false;
});

console.log('\n' + ok + ' checks passed');
