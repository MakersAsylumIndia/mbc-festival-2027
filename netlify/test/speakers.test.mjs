/* Live speakers: the Airtable table → the website (speakers.mjs lib + function, photos through
   residency-photo.mjs). Pretend Airtable and Blobs; no network. Run: npm test */
import assert from 'node:assert/strict';

var mem = new Map();
globalThis.__MBC_LOCK_WAIT = 1;
globalThis.__MBC_RATE = false;
globalThis.__MBC_STORE = {
  get: async function (k, o) { if (!mem.has(k)) return null; var v = mem.get(k); return o && o.type === 'arrayBuffer' ? v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength) : JSON.parse(v); },
  set: async function (k, v) { mem.set(k, Buffer.from(v)); },
  setJSON: async function (k, v) { mem.set(k, JSON.stringify(v)); },
  delete: async function (k) { mem.delete(k); },
  list: async function (o) { return { blobs: [...mem.keys()].filter(function (k) { return k.indexOf(o.prefix) === 0; }).map(function (k) { return { key: k }; }) }; }
};
function webp() { var b = Buffer.alloc(3000, 7); b.write('RIFF', 0); b.write('WEBP', 8); return b; }
function att(id) { return { id: id, url: 'https://v5.airtableusercontent.com/x/' + id, filename: id + '.webp', type: 'image/webp', size: 3000, thumbnails: {} }; }
/* field IDs of "Live speakers" */
var F = { name: 'fldp3Ww3FWF3y3Gcb', n: 'fld59yD9klMSUztJr', status: 'flddx2xVxWmjEJPuz', order: 'fldcPYC2T52iCtmZS', role: 'fldVp7bxJ3fyLBIK3', org: 'fld39vLBMnF6o3NnF', title: 'fld7UfOedRQnCSTro',
  talk: 'fldxDsSA6C7aouIxZ', bio: 'flddaXDstHdXGzVBu', photo: 'fldhFR5YMrVXin6BR', links: 'fldsZ5r9mxJvjVXcu', day: 'fldpZL6ZOESat4ULQ', time: 'fldjsWIoTG0jjQq31',
  bioApp: 'fld2jwcr4nVtZI6m2', photoApp: 'fldJeAcUKG3pvaVSJ', linksApp: 'fldQsMlRf744j5doL', topicApp: 'fldnuO9S5ssMYLZhY', whyApp: 'fldaR5ICJwQEQBRlR', nameApp: 'fld5JaLQU0lpOrHoP' };
function row(n, f) { var o = {}; o[F.n] = n; o[F.status] = 'Live'; o[F.name] = 'Speaker ' + n; return { id: 'recSPK' + n, fields: Object.assign(o, f || {}) }; }
var rows = [], down = false, fetched = [];
globalThis.fetch = async function (url) {
  if (url.indexOf('https://api.airtable.com/v0/appluoInSWbZ7x3uS/tblpbw7fcmfxcXZCU') === 0) {
    if (down) return new Response('{}', { status: 503 });
    return new Response(JSON.stringify({ records: rows }), { status: 200 });
  }
  if (url.indexOf('https://api.airtable.com/v0/appluoInSWbZ7x3uS/tbl3tzBzNBXfmwvGW') === 0) return new Response('{"records":[]}', { status: 200 });
  if (url.indexOf('https://v5.airtableusercontent.com/') === 0) { fetched.push(url); return new Response(webp(), { status: 200 }); }
  throw new Error('unexpected fetch ' + url);
};
process.env.AIRTABLE_TOKEN = 'pat_FAKE';

var SP = await import('../lib/speakers.mjs');
var list = (await import('../functions/speakers.mjs')).default, photo = (await import('../functions/residency-photo.mjs')).default;

var ok = 0;
async function t(name, f) { await f(); ok++; console.log('ok  ' + name); }
async function getList() { var r = await list(new Request('http://x/.netlify/functions/speakers')); return r.json(); }
async function getPhoto(id) { var r = await photo(new Request('http://x/residency-photo/' + id), { params: { id: id } }); return r.status; }
function set(n, k, v) { rows.filter(function (r) { return r.id === 'recSPK' + n; })[0].fields[F[k]] = v; }

await t('no speakers yet: an empty list, not an error', async function () {
  var b = await getList();
  assert.deepEqual(b.list, []);
});

await t('only Live speakers, in the team\'s order; the application fills what the row leaves empty', async function () {
  rows = [row(1), row(2), row(3), row(4)];
  set(1, 'order', 2); set(2, 'order', 1); set(3, 'status', 'Draft'); set(4, 'status', 'Hidden');
  set(1, 'role', 'Designer'); set(1, 'org', 'Sample Repair Café'); set(1, 'title', 'Repair as a public service'); set(1, 'talk', 'How a repair café started.');
  set(1, 'links', 'meera.example.in\nhttp://insecure.example.com'); set(1, 'day', 'Sun 24 Jan'); set(1, 'time', '11:00');
  set(2, 'name', ''); set(2, 'nameApp', ['Kabir Shah']); set(2, 'topicApp', ['Open hardware']); set(2, 'whyApp', ['Because it matters.']); set(2, 'bioApp', ['Researcher.']);
  set(2, 'linksApp', ['https://kabir.example.org']);
  await SP.refreshSpeakers();
  var b = await getList();
  assert.deepEqual(b.list.map(function (p) { return p.name; }), ['Kabir Shah', 'Speaker 1']);
  var k = b.list[0], m = b.list[1];
  assert.equal(k.title, 'Open hardware'); assert.equal(k.talk, 'Because it matters.'); assert.equal(k.bio, 'Researcher.'); assert.deepEqual(k.links, ['https://kabir.example.org/']);
  assert.equal(m.role, 'Designer'); assert.equal(m.org, 'Sample Repair Café'); assert.equal(m.day, 'Sun 24 Jan'); assert.equal(m.time, '11:00');
  assert.deepEqual(m.links, ['https://meera.example.in/'], 'only https links');
  assert.ok(!('order' in m) && !('rec' in m) && !('status' in m), 'no Airtable internals');
  assert.ok(!/email|phone|@/.test(JSON.stringify(b.list)), 'no contact details');
});

await t('photos: a Live speaker\'s (or their application\'s) is served; a draft\'s is not', async function () {
  set(1, 'photo', [att('attSPEAKERLIVE01A')]);
  set(2, 'photoApp', [att('attSPEAKERAPP001A')]);
  set(3, 'photo', [att('attSPEAKERDRAFTXA')]);
  await SP.refreshSpeakers();
  var b = await getList();
  assert.equal(b.list[1].photo, '/residency-photo/attSPEAKERLIVE01A');
  assert.equal(b.list[0].photo, '/residency-photo/attSPEAKERAPP001A');
  assert.equal(await getPhoto('attSPEAKERLIVE01A'), 200);
  assert.equal(await getPhoto('attSPEAKERAPP001A'), 200);
  assert.equal(await getPhoto('attSPEAKERDRAFTXA'), 404);
});

await t('a day that isn\'t a festival day is dropped; Airtable down keeps the last list', async function () {
  set(1, 'day', 'Someday');
  await SP.refreshSpeakers();
  assert.equal((await getList()).list[1].day, '');
  down = true;
  await assert.rejects(SP.refreshSpeakers());
  assert.equal((await getList()).list.length, 2);
  down = false;
});

console.log('\n' + ok + ' checks passed');
