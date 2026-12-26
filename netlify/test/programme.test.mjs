/* The programme (site/programme.js): who sees which days, slots and venues. Run: npm test */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
var P = createRequire(import.meta.url)('../../site/programme.js').MBC_PROGRAMME;

var ok = 0;
function t(name, f) { f(); ok++; console.log('ok  ' + name); }
function dates(v) { return v.map(function (d) { return d.date.slice(-2); }).join(' '); }
function hasVenue(v) { return v.some(function (d) { return d.slots.some(function (s) { return s.where; }); }); }

t('the public page: 18–24 Jan, no welcome evening, no check-out day, no venues', function () {
  var v = P.view('public');
  assert.equal(dates(v), '18 19 20 21 22 23 24');
  assert.equal(hasVenue(v), false);
  assert.ok(!JSON.stringify(v).match(/Opening ceremony|Backyard|Mabel House/));
});

t('residents: 17–24 Jan with the opening ceremony and meals, still no venues', function () {
  var v = P.view('resident');
  assert.equal(dates(v), '17 18 19 20 21 22 23 24');
  assert.equal(v[0].slots[0].what, 'Opening ceremony + welcome dinner');
  ['Community breakfast', 'Community lunch'].forEach(function (w) { assert.match(v[1].slots.filter(function (s) { return s.what === w; })[0].note, /buy(s)? their own|buy your own/, w); });
  assert.equal(hasVenue(v), false);
});

t('day pass: only The Festival (23–24 Jan), without the residents-only mornings', function () {
  var v = P.view('day');
  assert.equal(dates(v), '23 24');
  assert.ok(v.every(function (d) { return d.slots.every(function (s) { return s.for !== 'res' && !s.meal; }); }));
  assert.equal(P.startOf(v[0]).toISOString(), '2027-01-23T04:30:00.000Z', 'counts down to 10 AM India time');
});

t('the team: every day from arrival to check-out, with venues; slots in time order', function () {
  var v = P.view('team');
  assert.equal(dates(v), '17 18 19 20 21 22 23 24 25');
  assert.equal(hasVenue(v), true);
  v.forEach(function (d) {
    var ts = d.slots.map(function (s) { return s.t; }).filter(Boolean);
    assert.deepEqual(ts, ts.slice().sort(), d.date);
  });
  assert.equal(P.view('nobody').length, 0);
});

t('Mon–Fri all run the same rhythm: a morning and an afternoon Studio Experiment, 4 hours each (20 hours each over the week)', function () {
  var week = P.view('public').filter(function (d) { return d.tag === 'res'; });
  assert.equal(week.length, 5);
  week.forEach(function (d) {
    var st = d.slots.filter(function (s) { return s.kind === 'studio'; });
    assert.deepEqual(st.map(function (s) { return P.span(s) + ' ' + s.what; }), ['9 AM–1 PM Morning Studio Experiment', '2:30–6:30 PM Afternoon Studio Experiment'], d.date);
  });
  assert.ok(!JSON.stringify(P.days).match(/swap|Kickoff/i));
});

t('times read like the homepage', function () {
  assert.equal(P.clock('06:30'), '6:30 AM'); assert.equal(P.clock('13:00'), '1 PM'); assert.equal(P.clock('19:30'), '7:30 PM');
  assert.equal(P.span({ t: '09:30', end: '17:30' }), '9:30 AM–5:30 PM');
  assert.equal(P.span({ t: '10:00', end: '18:00' }), '10 AM–6 PM');
  assert.equal(P.span({ t: '19:00', end: 'late' }), '7 PM–late');
  assert.equal(P.short('2027-01-23'), 'Sat 23');
});

var FS = await import('node:fs'), BAKE = await import('../tools/bake-programme.mjs');
t('programme.html has the week written in (for readers without JavaScript), and it matches programme.js', function () {
  var fs = FS, B = BAKE;
  var page = fs.readFileSync(new URL('../../site/programme.html', import.meta.url), 'utf8');
  assert.equal(page, B.baked(), 'programme.html is out of date: run  npm run bake');
  assert.match(page, /<section class="pg-day fest" id="d23"/); assert.match(page, /The Festival|THE FESTIVAL/);
  assert.doesNotMatch(page, /SUN 17|Sunday 17 January/i, 'the residents-only opening stays off the public page');
  assert.doesNotMatch(page, /pg-v/, 'no venues on the public page');
});

console.log('\n' + ok + ' checks passed');
