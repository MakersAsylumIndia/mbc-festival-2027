/* The home page: choices carried to the tickets page, old addresses, live data, programme times.
   Reads the files only; no network. Run: npm test */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
var need = createRequire(import.meta.url), W = need('../../site/week-link.js'), P = need('../../site/programme.js').MBC_PROGRAMME;
var read = function (f) { return fs.readFileSync(new URL('../../site/' + f, import.meta.url), 'utf8'); };
var html = read('index.html'), tickets = read('tickets.html'), ok = 0;
function t(name, fn) { fn(); ok++; console.log('ok  ' + name); }

t('the week a visitor chose survives the trip to the tickets page', function () {
  [{ studios: 2, am: 8, pm: 14, meal: true, bed: true }, { studios: 2, am: 'later', pm: 9, meal: false, bed: false }, { studios: 2, am: '', pm: '', meal: true, bed: false },
    { studios: 1, am: 8, pm: '', meal: false, bed: true }, { studios: 1, am: '', pm: 14, meal: false, bed: false }, { studios: 1, am: '', pm: 'later', meal: true, bed: false }].forEach(function (w) {
    assert.deepEqual(W.read(W.link(w).split('?')[1]), w);
  });
  assert.equal(W.link({}), 'tickets.html?pass=resident');
  assert.equal(W.link({ studios: 1, am: 8, pm: 14 }), 'tickets.html?pass=resident&studios=1&am=8', 'one studio never carries two');
  assert.equal(W.read('?studios=1&am=8&pm=14').pm, '');
});
t('nonsense in the link is ignored', function () {
  assert.deepEqual(W.read('?am=<b>&pm=-3&meal=yes&bed=0&studios=9'), { studios: 2, am: '', pm: '', meal: false, bed: false });
  assert.deepEqual(W.read('?am=0&pm=99999'), { studios: 2, am: '', pm: '', meal: false, bed: false });
  assert.equal(W.link({ am: '"><script>', pm: '8&x=1' }), 'tickets.html?pass=resident');
});
t('both pages use the shared link file, before the script that needs it', function () {
  [html, tickets].forEach(function (h) { var a = h.indexOf('src="week-link.js"'); assert.ok(a > 0 && a < h.indexOf('src="residencies.js"')); });
});
t('old addresses of home page sections still land somewhere', function () {
  ['about', 'stats', 'unfolds', 'bardez', 'people', 'hosts', 'speakers', 'week', 'experiments', 'open', 'awards', 'tickets', 'involve', 'partners'].forEach(function (id) {
    assert.equal(html.split(' id="' + id + '"').length, 2, '#' + id);
  });
});
t('every link to a home page section, from any page, exists', function () {
  fs.readdirSync(new URL('../../site/', import.meta.url)).filter(function (f) { return /\.(html|js)$/.test(f); }).forEach(function (f) {
    (read(f).match(f === 'index.html' ? /href="#([\w-]+)"/g : /index\.html#([\w-]+)/g) || []).forEach(function (m) {
      var id = m.replace(/"$/, '').split('#')[1]; assert.ok(html.indexOf(' id="' + id + '"') > 0, f + ' → #' + id);
    });
  });
});
t('no id is used twice', function () {
  var ids = (html.match(/ id="[^"]+"/g) || []); assert.equal(new Set(ids).size, ids.length);
});
t('log in, menu, chat, statistics and share details are there', function () {
  ['data-login', 'id="menu"', 'src="login.js"', 'src="chat.js"', 'src="analytics.js"', 'property="og:image"', 'rel="canonical"', 'rel="icon"'].forEach(function (s) { assert.ok(html.indexOf(s) > 0, s); });
});
t('every photo and page the home page names exists', function () {
  (html.match(/(?:src|srcset|href)="(?!https?:|#|mailto:|tel:|\/)([^"'+]+)"/g) || []).forEach(function (m) {
    var f = m.replace(/^.*?="|"$/g, '').split(/[?#]/)[0]; assert.ok(fs.existsSync(new URL('../../site/' + f, import.meta.url)), f);
  });
});
t('the times under "What a day looks like" are the programme\'s', function () {
  var flow = html.match(/<ol id="flow">([\s\S]*?)<\/ol>/)[1], shown = (flow.match(/<li[^>]*><b>[^<]+/g) || []).map(function (x) { return x.split('<b>')[1]; });
  var want = P.flow.map(function (s) { var p = s.t.split(':'), h = +p[0]; return (h % 12 || 12) + (p[1] === '00' ? '' : ':' + p[1]) + (h < 12 ? ' am' : ' pm'); });
  assert.deepEqual(shown, want);
});
t('venues that are still to be confirmed are not named', function () {
  P.days.forEach(function (d) { d.slots.forEach(function (s) { if (s.where && !/Maker's Asylum|TBC/.test(s.where)) assert.ok(html.indexOf(s.where) < 0, s.where); }); });
});
t('forms in the list are real ones, so closed ones can leave by themselves', function () {
  var F = need('../../site/forms-config.js');
  (html.match(/data-form="(\w+)"/g) || []).forEach(function (m) { assert.ok(F.forms[m.split('"')[1]], m); });
});
t('the pass price is shown before GST, and the total with it, as in tickets-config.js', function () {
  var R = need('../../site/tickets-config.js').resident, inr = function (n) { return '₹' + n.toLocaleString('en-IN'); };
  assert.equal(R.early, Math.round(R.beforeGst.early * 1.18)); assert.equal(R.full, Math.round(R.beforeGst.full * 1.18));
  (html.match(/data-p="early">[^<]+/g) || []).forEach(function (m) { assert.equal(m.split('>')[1], inr(R.beforeGst.early) + ' + GST'); });
  (html.match(/data-p="full">[^<]+/g) || []).forEach(function (m) { assert.equal(m.split('>')[1], inr(R.beforeGst.full) + ' + GST'); });
  assert.ok(html.indexOf('aria-live="polite">' + inr(R.early)) > 0);
  [['early1', R.one.beforeGst.early], ['full1', R.one.beforeGst.full], ['now1', R.one.beforeGst.early], ['now2', R.beforeGst.early]].forEach(function (x) {
    var L = html.match(new RegExp('data-p="' + x[0] + '">[^<]+', 'g')) || []; assert.ok(L.length, x[0]);
    L.forEach(function (m) { assert.equal(m.split('>')[1], inr(x[1]) + ' + GST'); });
  });
});
t('each switch on the circuit board says what its word means', function () {
  var board = html.slice(html.indexOf('id="solder"'), html.indexOf('</section>', html.indexOf('id="solder"')));
  assert.equal((board.match(/class="dsw"/g) || []).length, 3);
  [0, 1, 2].forEach(function (i) { assert.ok(board.indexOf('aria-describedby="t' + i + '"') > 0); assert.match(board, new RegExp('<p id="t' + i + '"[^>]*>[^<]{20,}')); });
});
t('seats left, the awards section and dark mode are there', function () {
  assert.match(html, /seats?' \+ |' seat'/); assert.match(html, /<section class="band awds" id="awards">/); assert.match(html, /<a href="#awards">Maker Awards<\/a>/);
  assert.equal((html.match(/data-theme-switch[ >]/g) || []).length, 2);
  assert.ok(html.indexOf("getItem('mbc-theme')") < html.indexOf('<style>'), 'the colour mode is set before anything is drawn');
});
console.log('\n' + ok + ' checks passed');
