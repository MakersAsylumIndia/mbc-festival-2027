/* Cropped photos of people: the team's crops (lib/crops.mjs), the website's lists pointing at
   them, and /residency-photo/<id>-c<n> serving them. Pretend Blobs; no network. Run: npm test */
import assert from 'node:assert/strict';

var mem = new Map();
globalThis.__MBC_LOCK_WAIT = 1;
globalThis.__MBC_RATE = false;
globalThis.__MBC_STORE = {
  get: async function (k, o) {
    if (!mem.has(k)) return null;
    var v = mem.get(k);
    if (o && o.type === 'arrayBuffer') return v instanceof Uint8Array ? v.buffer.slice(v.byteOffset, v.byteOffset + v.length) : new TextEncoder().encode(v).buffer;
    return JSON.parse(v);
  },
  set: async function (k, v) { mem.set(k, new Uint8Array(v)); },
  setJSON: async function (k, v) { mem.set(k, JSON.stringify(v)); },
  delete: async function (k) { mem.delete(k); },
  list: async function (o) { return { blobs: [...mem.keys()].filter(function (k) { return k.indexOf(o.prefix) === 0; }).map(function (k) { return { key: k }; }) }; }
};
globalThis.fetch = async function (url) { throw new Error('unexpected fetch ' + url); };

var C = await import('../lib/crops.mjs');
var photo = (await import('../functions/residency-photo.mjs')).default;

var ok = 0;
async function t(name, f) { await f(); ok++; console.log('ok  ' + name); }
var A = 'attAAAAAAAAAAAAAA', B = 'attBBBBBBBBBBBBBB';
function webp(n) { var b = new Uint8Array(400 + n); b.set([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]); b[399] = n; return b; }
function jpeg() { var b = new Uint8Array(400); b.set([0xFF, 0xD8, 0xFF]); return b; }
async function get(id) { return photo(new Request('https://x/residency-photo/' + id), { params: { id: id } }); }

await t('no crops: the lists go out as they are', async function () {
  var d = { list: [{ photo: '/residency-photo/' + A }] };
  assert.equal(await C.withCrops(d), d);
});

await t('only WebP or JPEG crops, with a sane square', async function () {
  assert.equal(C.cropType(webp(1)), 'image/webp');
  assert.equal(C.cropType(jpeg()), 'image/jpeg');
  assert.equal(C.cropType(new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0, 0, 0, 0, 0, 0, 0, 0, 0])), null, 'PNG');
  assert.deepEqual(C.cleanCrop({ x: '0.5', y: 0.25, s: 0.4 }), { x: 0.5, y: 0.25, s: 0.4 });
  for (var bad of [{ x: 2, y: 0.5, s: 0.5 }, { x: 0.5, y: -1, s: 0.5 }, { x: 0.5, y: 0.5, s: 0 }, { x: 'a', y: 0.5, s: 0.5 }, {}, null]) assert.equal(C.cleanCrop(bad), null, JSON.stringify(bad));
  assert.deepEqual(C.parsePhotoId(A), { id: A, v: 0 });
  assert.deepEqual(C.parsePhotoId(A + '-c12'), { id: A, v: 12 });
  for (var no of ['att123', A + '-c', A + '-cx', '../' + A, A + '-c1-c2']) assert.equal(C.parsePhotoId(no), null, no);
});

await t('a crop: the photo field points at it, nothing else changes, and the cached list is left alone', async function () {
  await C.saveCrop(A, webp(1), { x: 0.5, y: 0.4, s: 0.6 }, 'admin@example.com');
  var cached = { list: [{ name: 'Host', photo: '/residency-photo/' + A, gallery: ['/residency-photo/' + A], leads: [{ photo: '/residency-photo/' + A }, { photo: '/residency-photo/' + B }] }] };
  var out = await C.withCrops(cached);
  assert.equal(out.list[0].photo, '/residency-photo/' + A + '-c1');
  assert.equal(out.list[0].leads[0].photo, '/residency-photo/' + A + '-c1', 'inside nested lists too');
  assert.equal(out.list[0].leads[1].photo, '/residency-photo/' + B, 'not cropped');
  assert.equal(out.list[0].gallery[0], '/residency-photo/' + A, 'only "photo" fields');
  assert.equal(cached.list[0].photo, '/residency-photo/' + A, 'the cache keeps the original');
  var l = await C.cropList(true);
  assert.equal(l[A].v, 1); assert.equal(l[A].by, 'admin@example.com'); assert.equal(l[A].s, 0.6);
});

await t('the cropped address serves the crop, for a week (a new crop gets a new address)', async function () {
  var r = await get(A + '-c1');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'image/webp');
  assert.match(r.headers.get('cache-control'), /immutable/);
  assert.equal(new Uint8Array(await r.arrayBuffer())[399], 1);
});

await t('cropping again: a new version, the old square is removed', async function () {
  await C.saveCrop(A, webp(2), { x: 0.5, y: 0.5, s: 0.5 }, 'admin@example.com');
  assert.equal((await C.cropList(true))[A].v, 2);
  assert.ok(!mem.has('img/crop/' + A + '-1'));
  assert.equal((await C.withCrops({ photo: '/residency-photo/' + A })).photo, '/residency-photo/' + A + '-c2');
  assert.equal(new Uint8Array(await (await get(A + '-c2')).arrayBuffer())[399], 2);
});

await t('an old or removed crop address falls back to the original photo', async function () {
  mem.set('img/' + A, jpeg());
  var r = await get(A + '-c1');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'image/jpeg', 'the original');
  await C.dropCrop(A);
  assert.equal((await C.cropList(true))[A], undefined);
  assert.ok(!mem.has('img/crop/' + A + '-2'));
  assert.equal((await get(A + '-c2')).headers.get('content-type'), 'image/jpeg');
  assert.equal((await C.withCrops({ photo: '/residency-photo/' + A })).photo, '/residency-photo/' + A);
});

await t('a made-up address is not found', async function () {
  assert.equal((await get('attZZ-c1')).status, 404);
  assert.equal((await get(A + '-c1-c2')).status, 404);
});

console.log('\n' + ok + ' crop checks passed');
