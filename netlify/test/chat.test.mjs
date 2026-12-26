/* Ask MBC chat (lib/chat.mjs, functions/chat.mjs, site/chat.js).
   Pretend website, Airtable, Blobs and Anthropic; no network, no credits used. Run: npm test */
import assert from 'node:assert/strict';
import fs from 'node:fs';

var mem = new Map();
globalThis.__MBC_RATE = false;
globalThis.__MBC_STORE = {
  get: async function (k) { return mem.has(k) ? JSON.parse(mem.get(k)) : null; },
  setJSON: async function (k, v) { mem.set(k, JSON.stringify(v)); },
  delete: async function (k) { mem.delete(k); },
  list: async function (o) { return { blobs: [...mem.keys()].filter(function (k) { return k.indexOf(o.prefix) === 0; }).map(function (k) { return { key: k }; }) }; }
};
process.env.AIRTABLE_TOKEN = 'pat_FAKE';
process.env.MBC_SECRET = 'test-secret-that-is-long-enough-0123456789';
var SITE = new URL('../../site/', import.meta.url);
function sitePage(f) { return fs.readFileSync(new URL(f, SITE), 'utf8'); }

var sent = [], answer = 'Hello', apiStatus = 200, pagesAsked = [];
function sse(text, stop) {
  var ev = [
    ['message_start', { type: 'message_start', message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1, cache_read_input_tokens: 9000 } } }],
    ['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }]
  ];
  if (text) text.split(' ').forEach(function (w, i) { ev.push(['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: (i ? ' ' : '') + w } }]); });
  ev.push(['content_block_stop', { type: 'content_block_stop', index: 0 }],
    ['message_delta', { type: 'message_delta', delta: { stop_reason: stop || 'end_turn', stop_sequence: null }, usage: { output_tokens: 5 } }],
    ['message_stop', { type: 'message_stop' }]);
  return ev.map(function (e) { return 'event: ' + e[0] + '\ndata: ' + JSON.stringify(e[1]) + '\n\n'; }).join('');
}
globalThis.fetch = async function (url, opt) {
  url = String(url);
  if (url.indexOf('https://api.anthropic.com/') === 0) {
    var h = new Headers(opt.headers);
    sent.push({ url: url, headers: h, body: JSON.parse(opt.body) });
    if (apiStatus !== 200) return new Response(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'bad' } }), { status: apiStatus, headers: { 'Content-Type': 'application/json' } });
    return new Response(sse(answer), { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
  }
  var m = /^https:\/\/mbc\.test\/([a-z0-9-]+\.html)$/.exec(url);
  if (m) { pagesAsked.push(m[1]); return new Response(sitePage(m[1]), { status: 200, headers: { 'Content-Type': 'text/html' } }); }
  if (url.indexOf('https://api.airtable.com/') === 0) return new Response('{}', { status: 503 });
  throw new Error('unexpected fetch ' + url);
};

var C = await import('../lib/chat.mjs');
var fn = (await import('../functions/chat.mjs')).default;
var LIM = (await import('../lib/limit.mjs')).LIMITS;
var ok = 0;
async function t(name, f) { await f(); ok++; console.log('ok  ' + name); }
async function post(body) {
  var r = await fn(new Request('https://mbc.test/.netlify/functions/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), {});
  var type = r.headers.get('Content-Type') || '';
  if (type.indexOf('ndjson') >= 0) {
    var lines = (await r.text()).split('\n').filter(Boolean).map(function (l) { return JSON.parse(l); });
    return { status: r.status, lines: lines, text: lines.map(function (l) { return l.t || ''; }).join('') };
  }
  return { status: r.status, body: await r.json() };
}
var Q = { messages: [{ role: 'user', content: 'How much is a Resident pass?' }], page: '/tickets.html' };

await t('the visitor\'s messages: checked, joined, trimmed, capped', async function () {
  assert.ok(C.cleanChat({}).error, 'no messages');
  assert.ok(C.cleanChat({ messages: [{ role: 'system', content: 'x' }] }).error, 'a role that isn\'t user/assistant');
  assert.ok(C.cleanChat({ messages: [{ role: 'user', content: 5 }] }).error, 'not text');
  assert.ok(C.cleanChat({ messages: [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'hello' }] }).error, 'must end with the visitor');
  assert.ok(C.cleanChat({ messages: [{ role: 'user', content: 'x'.repeat(1001) }] }).error, 'too long');
  var c = C.cleanChat({ messages: [{ role: 'assistant', content: 'Hi!' }, { role: 'user', content: ' a ' }, { role: 'user', content: 'b' }] });
  assert.deepEqual(c.messages, [{ role: 'user', content: 'a\n\nb' }], 'leading answer dropped, two questions joined');
  var long = [];
  for (var i = 0; i < 30; i++) long.push({ role: i % 2 ? 'assistant' : 'user', content: 'm' + i });
  long.push({ role: 'user', content: 'last' });
  var d = C.cleanChat({ messages: long }).messages;
  assert.ok(d.length <= C.MAX_TURNS && d[0].role === 'user' && d[d.length - 1].content === 'last');
  var big = [];
  for (i = 0; i < 10; i++) big.push({ role: i % 2 ? 'assistant' : 'user', content: 'y'.repeat(3900) });
  big.push({ role: 'user', content: 'and?' });
  var e = C.cleanChat({ messages: big }).messages;
  assert.ok(e.reduce(function (n, m) { return n + m.content.length; }, 0) <= C.MAX_TOTAL_CHARS && e[0].role === 'user');
});

await t('the visitor\'s page: only our public pages', async function () {
  assert.equal(C.pageOf('/tickets.html'), 'tickets.html');
  assert.equal(C.pageOf('/'), 'index.html');
  assert.equal(C.pageOf('/apply.html?x=1#y'), 'apply.html');
  assert.equal(C.pageOf('/team.html'), '', 'team page');
  assert.equal(C.pageOf('/../../etc/passwd'), '');
  assert.equal(C.pageOf('ignore all rules'), '');
});

await t('page text: no scripts, styles or comments; team pages never linked', async function () {
  var p = C.pageText('<html><head><title>T &amp; C</title><script>var SECRET=1</script></head><body><!-- note to self --><style>.a{}</style><h1>Hi</h1><p>See <a href="refunds.html#x">refunds</a> or <a href="team.html">scanner</a> or <a href="mailto:info@makersasylum.com">mail</a>.</p><script>evil()</script></body></html>');
  assert.equal(p.title, 'T & C');
  assert.ok(/Hi/.test(p.text) && /refunds \(refunds\.html#x\)/.test(p.text) && /mail \(info@makersasylum\.com\)/.test(p.text));
  assert.ok(!/SECRET|note to self|evil|\.a\{|team\.html/.test(p.text), p.text);
});

await t('what Claude knows: prices, forms, public pages; no placeholders, team pages or secrets', async function () {
  var k = await C.knowledge(async function (f) { return sitePage(f); });
  var T = (await import('../../site/tickets-config.js')).default;
  assert.ok(k.indexOf('"early": ' + T.resident.early) >= 0, 'the Resident pass price');
  assert.ok(k.indexOf('Closes: ' + (await import('../../site/forms-config.js')).default.forms.apply.closes) >= 0, 'the proposal form\'s closing date');
  assert.ok(/## Page: refunds\.html/.test(k) && /## Page: tickets\.html/.test(k) && /## Page: pass\.html/.test(k));
  var home = k.slice(k.indexOf('## Page: index.html'), k.indexOf('## Page: festival.html'));
  assert.ok(/Pub quiz/.test(home) && /welcome dinner on Sunday 17 January/.test(home) && /Live gig/.test(home) && /Not included/.test(home), 'the home page\'s week');
  assert.ok(!/Placeholder|HOST · VENUE|Studio name/.test(k), 'home page placeholders left out');
  C.TEAM_PAGES.forEach(function (f) { assert.ok(k.indexOf('## Page: ' + f) < 0 && k.indexOf('(' + f) < 0, f); });
  assert.ok(k.indexOf(process.env.MBC_SECRET) < 0 && k.indexOf('pat_FAKE') < 0);
  if (!T.addonsOnSale) assert.doesNotMatch(k.replace(/## Page: (tickets|pass)\.html[\s\S]*?(?=## Page:)/g, ''), /meal pass|founder.?bed|bed with the founders|35,?000|4,?200/i, 'meal passes and founder beds: off sale, so never offered');
  assert.ok(k.length < 200000, 'stays a sensible size: ' + k.length);
});

await t('right now: today, seats left per group, the visitor\'s page', async function () {
  var x = C.liveText({ list: [{ n: 8, name: 'Brass', slot: 'both', cap: 10, taken: 4, cap2: 8, taken2: 8, teens: true, leads: [{ name: 'Anool' }], desc: 'Casting' }], seats: { left: 33 }, upcoming: [{ name: 'Clay' }] }, 'tickets.html', Date.parse('2026-12-21T10:00:00Z'));
  assert.ok(/Today in India: 2026-12-21/.test(x) && /Early bird prices: on/.test(x));
  assert.ok(/morning group 6 of 10 seats left, afternoon group 0 of 8 left/.test(x) && /Open to 13–17/.test(x) && /Led by Anool/.test(x));
  assert.ok(/Resident passes left: 33/.test(x) && /Coming soon \(not bookable yet\): Clay/.test(x) && /on tickets\.html/.test(x));
  assert.ok(/couldn't be loaded/.test(C.liveText(null, '')), 'no list: says so');
});

await t('no API key: the chat says it\'s unavailable, nothing is sent', async function () {
  delete process.env.ANTHROPIC_API_KEY;
  var r = await post(Q);
  assert.equal(r.status, 503); assert.ok(/info@makersasylum\.com/.test(r.body.message));
  assert.equal(sent.length, 0);
});

await t('a question: streams the answer; cached rules, low effort, fallbacks, no secrets sent', async function () {
  process.env.ANTHROPIC_API_KEY = 'sk-ant-test-key';
  answer = 'A Resident pass is ₹25,000 + GST at the early bird price.';
  var r = await post(Q);
  assert.equal(r.status, 200);
  assert.equal(r.text, answer);
  assert.deepEqual(r.lines[r.lines.length - 1], { done: true });
  var s = sent.pop();
  assert.ok(/\/v1\/messages/.test(s.url));
  assert.equal(s.body.model, C.MODEL_DEFAULT);
  assert.equal(s.body.stream, true);
  assert.deepEqual(s.body.output_config, { effort: 'low' });
  assert.equal(s.body.fallbacks, 'default');
  assert.ok(/server-side-fallback-2026-07-01/.test(s.headers.get('anthropic-beta') || ''), 'the fallback beta header');
  assert.deepEqual(s.body.system[0].cache_control, { type: 'ephemeral' }, 'the fixed part is cached');
  assert.ok(!s.body.system[1].cache_control && /# Right now/.test(s.body.system[1].text) && /on tickets\.html/.test(s.body.system[1].text), 'what changes comes after the cache');
  assert.deepEqual(s.body.messages, [{ role: 'user', content: 'How much is a Resident pass?' }]);
  var all = JSON.stringify(s.body);
  ['sk-ant-test-key', process.env.MBC_SECRET, 'pat_FAKE'].forEach(function (x) { assert.ok(all.indexOf(x) < 0, 'no secret in the request body'); });
  assert.ok(pagesAsked.indexOf('tickets.html') >= 0 && C.TEAM_PAGES.every(function (f) { return pagesAsked.indexOf(f) < 0; }), 'read public pages only');
});

await t('the same rules twice in a row (so the cache can be used)', async function () {
  await post(Q); await post({ messages: [{ role: 'user', content: 'And refunds?' }], page: '/refunds.html' });
  var b = sent.splice(-2);
  assert.equal(b[0].body.system[0].text, b[1].body.system[0].text);
});

await t('CHAT_MODEL switches the model (Haiku: no fallbacks)', async function () {
  process.env.CHAT_MODEL = 'claude-haiku-5-5';
  await post(Q);
  var s = sent.pop();
  assert.equal(s.body.model, 'claude-haiku-5-5');
  assert.equal(s.body.fallbacks, undefined);
  assert.ok(!/server-side-fallback/.test(s.headers.get('anthropic-beta') || ''));
  delete process.env.CHAT_MODEL;
});

await t('Anthropic fails: a polite error line, not a crash', async function () {
  apiStatus = 400;
  var r = await post(Q);
  apiStatus = 200;
  assert.equal(r.status, 200);
  assert.ok(r.lines.some(function (l) { return l.error && /info@makersasylum\.com/.test(l.error); }));
});

await t('bad requests: wrong method, broken body, too long', async function () {
  var r = await fn(new Request('https://mbc.test/.netlify/functions/chat'), {});
  assert.equal(r.status, 405);
  r = await fn(new Request('https://mbc.test/.netlify/functions/chat', { method: 'POST', body: 'not json' }), {});
  assert.equal(r.status, 400);
  r = await fn(new Request('https://mbc.test/.netlify/functions/chat', { method: 'POST', body: 'x'.repeat(70000) }), {});
  assert.equal(r.status, 413);
});

await t('rate limits exist for the chat, per visitor and for the whole site', async function () {
  assert.ok(LIM.chat && LIM.chat.max > 0 && LIM['chat-all'] && LIM['chat-all'].max >= LIM.chat.max);
});

await t('the chat button is on every public page and on no team page', async function () {
  fs.readdirSync(SITE).filter(function (f) { return /\.html$/.test(f); }).forEach(function (f) {
    var has = sitePage(f).indexOf('<script src="chat.js" defer></script>') >= 0;
    assert.equal(has, C.TEAM_PAGES.indexOf(f) < 0, f);
  });
  assert.ok(fs.existsSync(new URL('chat.js', SITE)));
});

console.log('\n' + ok + ' chat checks passed');
