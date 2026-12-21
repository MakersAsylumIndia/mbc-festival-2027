/* Live residencies: the Airtable table → the website (catalog.mjs, residencies.mjs,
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

/* pretend Airtable: the Live residencies table and the photos' download links */
function webp() { var b = Buffer.alloc(3000, 7); b.write('RIFF', 0); b.write('WEBP', 8); return b; }
/* a 3 MB MP4 clip: "ftyp" + an "isom" brand, then filler that counts up (so a range can be checked) */
function mp4() { var b = Buffer.alloc(3 * 1024 * 1024); for (var i = 0; i < b.length; i++) b[i] = i % 251; b.writeUInt32BE(24, 0); b.write('ftypisom', 4); return b; }
function clip(id) { return { id: id, url: 'https://v5.airtableusercontent.com/x/' + id, filename: id + '.mp4', type: 'video/mp4', size: 3 * 1024 * 1024, thumbnails: {} }; }
function att(id) { return { id: id, url: 'https://v5.airtableusercontent.com/x/' + id, filename: id + '.webp', type: 'image/webp', size: 3000, thumbnails: {} }; }
function row(n, f) {
  return { id: 'recLIVE' + n, fields: Object.assign({ fldChltTYF2rkIUAy: 'Experiment 0' + n, flddc2bKUqAHGfVod: n, fldgnXlT7tFrqQpNo: 'Live', fldrBJYcQOBdwXNFQ: 'Theme ' + n, fldsTU75laCPJ2uZ2: 10, fldWQtcs4WZrRgXW4: n % 2 ? 'Morning' : 'Afternoon' }, f || {}) };
}
var rows = [1, 2, 3, 4, 5].map(function (n) { return row(n); }), down = false, fetched = [];
globalThis.fetch = async function (url) {
  if (url.indexOf('https://api.airtable.com/v0/appluoInSWbZ7x3uS/tbl3tzBzNBXfmwvGW') === 0) {
    if (down) return new Response('{}', { status: 503 });
    return new Response(JSON.stringify({ records: rows }), { status: 200 });
  }
  if (url.indexOf('https://api.airtable.com/v0/appluoInSWbZ7x3uS/tblpbw7fcmfxcXZCU') === 0) return new Response('{"records":[]}', { status: 200 });   /* Live speakers: none */
  if (url.indexOf('https://v5.airtableusercontent.com/') === 0) { fetched.push(url); return new Response(/VID/.test(url) ? mp4() : webp(), { status: 200 }); }
  throw new Error('unexpected fetch ' + url);
};
process.env.AIRTABLE_TOKEN = 'pat_FAKE';

var CORE = await import('../lib/core.mjs'), STORE = await import('../lib/store.mjs'), CAT = await import('../lib/catalog.mjs');
var list = (await import('../functions/residencies.mjs')).default, photo = (await import('../functions/residency-photo.mjs')).default;
var R = await import('../lib/residency.mjs');

var ok = 0;
async function t(name, f) { await f(); ok++; console.log('ok  ' + name); }
async function getList() { STORE.forgetResidencies(); var r = await list(new Request('http://x/.netlify/functions/residencies')); return r.json(); }
async function getPhoto(id) { var r = await photo(new Request('http://x/residency-photo/' + id), { params: { id: id } }); return { status: r.status, type: r.headers.get('content-type'), size: (await r.arrayBuffer()).byteLength }; }
var buyer = { name: 'Meera Iyer', email: 'meera@example.com', phone: '+91 9820011223', pincode: '403507', city: 'North Goa', district: 'North Goa', state: 'Goa', country: 'India' };
function resident(exp) { return { buyer: buyer, residents: [{ name: 'Asha Rao', dob: '1990-01-01', email: 'asha@example.com', phone: '+91 9811111111', experiment: exp % 2 ? exp : 1, experiment2: exp % 2 ? 4 : exp }] }; }   /* odd rows run in the mornings, even ones in the afternoons */

await t('the website copies Live residencies from Airtable; the residency numbers are the No. column', async function () {
  var b = await getList();
  assert.equal(b.list.length, 5);
  assert.deepEqual(b.list.map(function (e) { return e.n; }), [1, 2, 3, 4, 5]);
  assert.equal(CORE.TICKETS.experiments[3].rec, 'recLIVE4');
  assert.equal(CORE.expName(CORE.TICKETS.experiments[3]), 'Experiment 04 · Theme 4');
});

await t('a new Live row shows up and can be booked; Draft and Hidden rows are off the website and not bookable', async function () {
  rows.push(row(6, { fldChltTYF2rkIUAy: 'Soft circuits on handloom', fldrBJYcQOBdwXNFQ: '', fldsTU75laCPJ2uZ2: 8, fldlIKUgarYGGhHUZ: 'Weaving with conductive thread.',
    fldYkPobxgFHZLqAH: 'Anita Kulkarni — Textile engineer', flda7NwJW1nrRQXAx: 'Scissors\nOld fabric', fldMVJr2Su99SRewo: 'Weaver\'s shed', fldSiaj2BpCAQZIE8: '~2 km' }));
  rows.push(row(7, { fldgnXlT7tFrqQpNo: 'Draft', fldChltTYF2rkIUAy: 'Not ready yet' }));
  rows[1].fields.fldgnXlT7tFrqQpNo = 'Hidden';
  await CAT.refreshResidencies();
  var b = await getList();
  assert.deepEqual(b.list.map(function (e) { return e.n; }), [1, 3, 4, 5, 6]);
  var six = b.list[4];
  assert.equal(six.name, 'Soft circuits on handloom'); assert.equal(six.cap, 8); assert.equal(six.taken, 0);
  assert.deepEqual(six.leads, [{ name: 'Anita Kulkarni', role: 'Textile engineer' }]); assert.deepEqual(six.bring, ['Scissors', 'Old fabric']);
  assert.ok(!('rec' in six) && !('status' in six), 'no Airtable internals on the public list');
  assert.ok(b.all.some(function (e) { return e.n === 2 && e.live === false; }), 'the team scanner still knows the hidden one');
  assert.ok(!b.all.some(function (e) { return e.n === 7; }), 'drafts stay private');
  assert.equal(CORE.price(resident(6), await STORE.sold()).errors, undefined);
  assert.match(CORE.price(resident(2), await STORE.sold()).errors[0], /isn't open any more/);
  assert.match(CORE.price(resident(7), await STORE.sold()).errors[0], /isn't open any more/);
});

await t('picking on My pass: a hidden residency is refused; its name is still known for people already in it', async function () {
  await STORE.setJSON('pass/P-TEST0001', { id: 'P-TEST0001', kind: 'resident', name: 'Asha', orderId: 'order_X', experiment: '' });
  var r = await R.setResidency('P-TEST0001', 2, 'resident', 'asha@example.com');
  assert.equal(r.ok, false); assert.match(r.message, /isn't open/);
  assert.equal(R.expLabel(2), 'Experiment 02 · Theme 2');
  assert.deepEqual((await R.studios()).map(function (s) { return s.n; }), [1, 3, 4, 5, 6]);
});

await t('photos: served from our own copy for live residencies (and their application); drafts\' photos are not', async function () {
  rows[5].fields.fldQVu2RWcwZnmCGN = [att('attPHOTOLIVE0001A')];
  rows[5].fields.fldUXJEpLPcxfiDHC = [att('attHOSTFROMAPP01A')];   /* host photo from the linked application */
  rows[6].fields.fldQVu2RWcwZnmCGN = [att('attPHOTODRAFT001A')];
  await CAT.refreshResidencies();
  var six = (await getList()).list[4];
  assert.equal(six.image, '/residency-photo/attPHOTOLIVE0001A');
  assert.equal(six.leads[0].photo, '/residency-photo/attHOSTFROMAPP01A');
  var p = await getPhoto('attPHOTOLIVE0001A');
  assert.equal(p.status, 200); assert.equal(p.type, 'image/webp');
  assert.equal((await getPhoto('attPHOTOLIVE0001A')).status, 200);
  assert.equal(fetched.length, 1, 'copied from Airtable once, then served from Blobs');
  assert.equal((await getPhoto('attPHOTODRAFT001A')).status, 404);
  assert.equal((await getPhoto('attNOTINTHELIST1A')).status, 404);
  assert.equal((await getPhoto('../../etc/passwd')).status, 404);
});

await t('the Studio Experiments page gets everything from the host form: outcome, host bio + links, the studio (never its address)', async function () {
  Object.assign(rows[5].fields, {
    fldTxHFOxhEn7Zlfl: ['A woven panel that lights up when touched.'],            /* outcome, from the application */
    fldX6w2rV04il3qla: ['Textile engineer.\n\nRuns a handloom studio.'],          /* host bio, from the application */
    fldLPD5UdFS0F3nnk: 'anita.example.in\nhttp://insecure.example.com\njavascript:alert(1)\nhttps://instagram.com/anita',
    fldyY06e33Xr8H5Sg: ['Weaver\'s shed'], fldFiojP101w5Vlqn: ['A shed with six looms.'], fld5XJKynmdrYurCU: [['Wi-Fi', 'Power backup'], ['Wi-Fi']],
    fld9G3i3cDUIQOC7X: [att('attSTUDIOLIVE001A')]
  });
  rows[6].fields.fld9G3i3cDUIQOC7X = [att('attSTUDIODRAFT01A')];
  await CAT.refreshResidencies();
  var six = (await getList()).list[4];
  assert.equal(six.outcome, 'A woven panel that lights up when touched.');
  assert.equal(six.bio, 'Textile engineer.\n\nRuns a handloom studio.');
  assert.deepEqual(six.links, ['https://anita.example.in/', 'https://instagram.com/anita'], 'only https links reach the page');
  assert.deepEqual(six.studio, { name: 'Weaver\'s shed', desc: 'A shed with six looms.', facilities: ['Wi-Fi', 'Power backup'], photos: ['/residency-photo/attSTUDIOLIVE001A'], videos: [] });
  assert.ok(!/address|lat|lng|phone|email|contact/i.test(JSON.stringify(six.studio)), 'no address or contact');
  assert.equal((await getPhoto('attSTUDIOLIVE001A')).status, 200);
  assert.equal((await getPhoto('attSTUDIODRAFT01A')).status, 404, 'a draft\'s studio photos stay private');
  /* the row's own text wins over the application's */
  rows[5].fields.fldn1MpdbgeATi6oK = 'Edited by the team.';
  await CAT.refreshResidencies();
  assert.equal((await getList()).list[4].outcome, 'Edited by the team.');
});

await t('video clips and YouTube / Vimeo links play on the page; clips are served in parts; the team\'s links win', async function () {
  Object.assign(rows[5].fields, {
    fldQVu2RWcwZnmCGN: [att('attLIVEPHOTO0001A'), clip('attVIDLIVE000001A')],        /* the row's own photos + a clip */
    fld9G3i3cDUIQOC7X: [att('attSTUDIOLIVE001A'), clip('attVIDSTUDIO0001A')],
    fld2ObAwLh4ZE1L7x: ['https://youtu.be/dQw4w9WgXcQ\nhttps://example.com/not-a-video\nhttps://vimeo.com/76979871']
  });
  await CAT.refreshResidencies();
  var six = (await getList()).list[4];
  assert.deepEqual(six.gallery, ['/residency-photo/attLIVEPHOTO0001A'], 'clips stay out of the photo carousel');
  assert.deepEqual(six.videos, [{ src: '/residency-photo/attVIDLIVE000001A', type: 'video/mp4' }]);
  assert.deepEqual(six.studio.videos, [{ src: '/residency-photo/attVIDSTUDIO0001A', type: 'video/mp4' }]);
  assert.deepEqual(six.videoLinks, [{ site: 'youtube', id: 'dQw4w9WgXcQ' }, { site: 'vimeo', id: '76979871' }]);
  /* served in parts of at most 2 MB, with the right byte range */
  var r = await photo(new Request('http://x/residency-photo/attVIDLIVE000001A', { headers: { Range: 'bytes=100-199' } }), { params: { id: 'attVIDLIVE000001A' } });
  assert.equal(r.status, 206); assert.equal(r.headers.get('content-type'), 'video/mp4'); assert.equal(r.headers.get('content-range'), 'bytes 100-199/3145728');
  var b = new Uint8Array(await r.arrayBuffer()); assert.equal(b.length, 100); assert.equal(b[0], 100 % 251);
  r = await photo(new Request('http://x/residency-photo/attVIDLIVE000001A', { headers: { Range: 'bytes=0-' } }), { params: { id: 'attVIDLIVE000001A' } });
  assert.equal(r.status, 206); assert.equal(r.headers.get('content-range'), 'bytes 0-2097151/3145728'); assert.equal(r.headers.get('netlify-cdn-cache-control'), 'no-store');
  r = await photo(new Request('http://x/residency-photo/attVIDLIVE000001A', { headers: { Range: 'bytes=9999999-' } }), { params: { id: 'attVIDLIVE000001A' } });
  assert.equal(r.status, 416);
  /* the team's own Video links replace the proposal's */
  rows[5].fields.fldR078yO4Kb4Rvjd = 'https://www.youtube.com/watch?v=aaaaaaaaaaa';
  await CAT.refreshResidencies();
  assert.deepEqual((await getList()).list[4].videoLinks, [{ site: 'youtube', id: 'aaaaaaaaaaa' }]);
});

await t('co-hosts from the proposal: a card each with their own photo, lines and links; never their email or phone', async function () {
  var AT = await import('../lib/airtable.mjs'), tag = AT.picTag('ravi@example.com');
  function coPic(id, name) { var a = att(id); a.filename = name; return a; }
  Object.assign(rows[2].fields, {
    fldPeqj2FMSq2mPId: ['Neha Lead'], fldUXJEpLPcxfiDHC: [att('attLEADHOST00001A')],
    fldmzT4aUgcytQPzQ: ['Ravi Menon · ravi@example.com · +91 98200 11111\nLinks: ravi.example.in\nAbout: Builds sensors into clothes.\n\nSara Dias · sara@example.com · +91 98200 33333'],
    fldXidMsWDEbUkSwt: [coPic('attCOHOSTRAVI0001', 'cohost-' + tag + '-app-0000000a.webp')]
  });
  await CAT.refreshResidencies();
  var three = (await getList()).list.filter(function (e) { return e.n === 3; })[0];
  assert.deepEqual(three.leads, [
    { name: 'Neha Lead', role: 'Studio Experiment Host', photo: '/residency-photo/attLEADHOST00001A' },
    { name: 'Ravi Menon', role: 'Co-host', photo: '/residency-photo/attCOHOSTRAVI0001', bio: 'Builds sensors into clothes.', links: ['https://ravi.example.in/'] },
    { name: 'Sara Dias', role: 'Co-host' }]);
  assert.ok(!/@|98200/.test(JSON.stringify(await getList())), 'no co-host email or phone on the website');
  assert.equal((await getPhoto('attCOHOSTRAVI0001')).status, 200);
  /* the team wrote the Leads: only those show, and a co-host among them gets their photo and lines */
  rows[2].fields.fldYkPobxgFHZLqAH = 'Neha Lead — Textiles\nRavi Menon — Electronics';
  await CAT.refreshResidencies();
  three = (await getList()).list.filter(function (e) { return e.n === 3; })[0];
  assert.deepEqual(three.leads.map(function (l) { return [l.name, l.role, l.photo || '', l.bio || '']; }),
    [['Neha Lead', 'Textiles', '/residency-photo/attLEADHOST00001A', ''], ['Ravi Menon', 'Electronics', '/residency-photo/attCOHOSTRAVI0001', 'Builds sensors into clothes.']]);
  /* a photo the team added by hand (not from the form): it goes to the co-host without one */
  rows[2].fields.fldYkPobxgFHZLqAH = 'Neha Lead — Textiles\nRavi Menon — Electronics\nSara Dias — Co-host';
  rows[2].fields.fldXidMsWDEbUkSwt = [coPic('attCOHOSTRAVI0001', 'cohost-' + tag + '-app-0000000a.webp'), coPic('attCOHOSTSARA0001', 'WhatsApp Image.jpeg')];
  await CAT.refreshResidencies();
  three = (await getList()).list.filter(function (e) { return e.n === 3; })[0];
  assert.deepEqual(three.leads.map(function (l) { return [l.name, l.photo || '']; }),
    [['Neha Lead', '/residency-photo/attLEADHOST00001A'], ['Ravi Menon', '/residency-photo/attCOHOSTRAVI0001'], ['Sara Dias', '/residency-photo/attCOHOSTSARA0001']]);
  /* two hand-added photos for one co-host without a photo: can't tell which, so none */
  rows[2].fields.fldXidMsWDEbUkSwt.push(coPic('attCOHOSTXTRA0001', 'other.jpeg'));
  await CAT.refreshResidencies();
  three = (await getList()).list.filter(function (e) { return e.n === 3; })[0];
  assert.equal(three.leads[2].photo, undefined);
  ['fldPeqj2FMSq2mPId', 'fldUXJEpLPcxfiDHC', 'fldmzT4aUgcytQPzQ', 'fldXidMsWDEbUkSwt', 'fldYkPobxgFHZLqAH'].forEach(function (k) { delete rows[2].fields[k]; });
  await CAT.refreshResidencies();
});

await t('two Studio Experiments per resident: one morning, one afternoon; a row with no Slot stays off the website', async function () {
  await CAT.refreshResidencies();
  var sold = await STORE.sold();
  function errs(am, pm) { return CORE.price({ buyer: buyer, residents: [{ name: 'Asha Rao', dob: '1990-01-01', email: 'asha@example.com', phone: '+91 9811111111', experiment: am, experiment2: pm }] }, sold).errors; }
  assert.equal(errs(1, 4), undefined);
  assert.match(errs(4, 1).join(' '), /morning Studio Experiment isn't open any more/, 'an afternoon studio in the morning slot is refused');
  assert.match(errs(1, '').join(' '), /needs an afternoon Studio Experiment/);
  assert.match(errs('', 4).join(' '), /needs a morning Studio Experiment/);
  /* early bird: either slot (or both) can be left for later */
  globalThis.__MBC_NOW = new Date('2026-12-10T12:00:00+05:30').getTime();
  assert.equal(errs('later', 4), undefined); assert.equal(errs(1, 'later'), undefined); assert.equal(errs('later', 'later'), undefined);
  globalThis.__MBC_NOW = new Date('2027-01-01T12:00:00+05:30').getTime();
  assert.match(errs('later', 4).join(' '), /needs a morning Studio Experiment/, 'not after the early bird ends');
  delete globalThis.__MBC_NOW;
  /* a Live row nobody gave a Slot: not on the website, not bookable */
  rows.push(row(8, { fldWQtcs4WZrRgXW4: null }));
  await CAT.refreshResidencies();
  assert.ok(!(await getList()).list.some(function (e) { return e.n === 8; }));
  assert.match(errs(8, 4).join(' '), /isn't open any more/);
  rows.pop(); await CAT.refreshResidencies();
});

await t('an Upcoming row shows as coming soon: name, theme, icon and a few lines, never bookable or counted', async function () {
  rows.push(row(9, { fldgnXlT7tFrqQpNo: 'Upcoming', fldChltTYF2rkIUAy: 'Build your own synth', fldrBJYcQOBdwXNFQ: 'Synths + sound', flda20VeAhyNKTj8E: 'music',
    fldlIKUgarYGGhHUZ: 'Oscillators and filters.', fldYkPobxgFHZLqAH: 'Secret Host — Synths', fldsTU75laCPJ2uZ2: 12, fldg28CWqDWKYBDK8: ' #Synth ' }));
  await CAT.refreshResidencies(); await STORE.sold();
  var b = await getList();
  assert.ok(!b.list.some(function (e) { return e.n === 9; }), 'not in the bookable list');
  assert.deepEqual(b.upcoming, [{ n: 9, link: 'synth', name: 'Build your own synth', theme: 'Synths + sound', icon: 'music', desc: 'Oscillators and filters.', slot: 'am' }]);
  assert.ok(!b.all.some(function (e) { return e.n === 9; }), 'not offered anywhere a residency is picked');
  assert.ok(!CORE.expLive(9), 'cannot be booked');
  assert.ok((CORE.price(resident(9), { residents: 0 }).errors || []).length, 'a booking for it is refused');
  rows.pop(); await CAT.refreshResidencies();
});

await t('Resident passes stop at the seats of the smaller slot (every resident takes one of each)', async function () {
  await CAT.refreshResidencies(); await STORE.sold();
  var setLimit = CORE.TICKETS.residentPasses; CORE.TICKETS.residentPasses = 0;
  var seats = CORE.residentSeats({ residents: 0 });
  assert.deepEqual([seats.am, seats.pm, seats.total], [30, 18, 18], 'mornings: Nos. 1, 3, 5 (10 each); afternoons: No. 4 (10) + No. 6 (8)');
  function two(n) { var o = resident(1); o.residents.push(Object.assign({}, o.residents[0], { name: 'Dev Rao', email: 'dev@example.com', phone: '+91 9822222222' })); o.residents.length = n; return o; }
  assert.equal(CORE.price(two(2), { residents: 16 }).errors, undefined);
  assert.match(CORE.price(two(2), { residents: 17 }).errors.join(' '), /Only 1 Resident pass left/);
  assert.match(CORE.price(two(1), { residents: 18 }).errors.join(' '), /Resident passes are sold out/);
  assert.deepEqual(CORE.overCaps({ residents: 19 }, { residents: 1 }), ['Resident passes oversold: 19 of 18 (the smaller of 30 morning and 18 afternoon seats).']);
  var b = await getList();
  assert.equal(b.seats.total, 18); assert.equal(b.seats.left, 18);
  /* a set number of Resident passes (residentPasses) replaces the smaller slot */
  CORE.TICKETS.residentPasses = 50;
  seats = CORE.residentSeats({ residents: 40 });
  assert.deepEqual([seats.total, seats.left], [50, 10]);
  assert.equal(CORE.price(two(2), { residents: 48 }).errors, undefined);
  assert.match(CORE.price(two(2), { residents: 49 }).errors.join(' '), /Only 1 Resident pass left/);
  assert.deepEqual(CORE.overCaps({ residents: 51 }, { residents: 1 }), ['Resident passes oversold: 51 of 50 (the set limit, residentPasses in tickets-config.js).']);
  CORE.TICKETS.residentPasses = setLimit;
});

await t('every studio: one morning and one afternoon Studio Experiment, same seats; each page names its partner', async function () {
  function link(n, studio, name) { var r = rows.find(function (x) { return x.id === 'recLIVE' + n; }); r.fields.fldx48ZCpdTEKuW9V = [studio]; r.fields.fldyY06e33Xr8H5Sg = [name]; }
  link(1, 'recSTUDIOA', 'Studio A'); link(4, 'recSTUDIOA', 'Studio A');   /* No. 1 mornings + No. 4 afternoons, 10 seats each */
  link(3, 'recSTUDIOB', 'Studio B'); link(6, 'recSTUDIOB', 'Studio B');   /* No. 3 mornings (10) + No. 6 afternoons (8) */
  link(5, 'recSTUDIOC', 'Studio C');                                       /* No. 5 mornings, nothing in the afternoons */
  await CAT.refreshResidencies();
  var b = await getList(), one = b.list.find(function (e) { return e.n === 1; }), four = b.list.find(function (e) { return e.n === 4; });
  assert.deepEqual(one.pair, { n: 4, name: 'Experiment 04', slot: 'pm' });
  assert.deepEqual(four.pair, { n: 1, name: 'Experiment 01', slot: 'am' });
  assert.ok(!('studioRec' in one), 'the studio record stays off the website');
  var probs = CAT.studioProblems((await STORE.getJSON('config/residencies')).list);
  assert.deepEqual(probs, [
    'Studio B: the morning one (No. 3 Experiment 03) has 10 seats and the afternoon one (No. 6 Soft circuits on handloom) has 8. They should match.',
    'Studio C has no afternoon Studio Experiment (only No. 5 Experiment 05).']);
  rows.forEach(function (r) { delete r.fields.fldx48ZCpdTEKuW9V; delete r.fields.fldyY06e33Xr8H5Sg; });
  await CAT.refreshResidencies();
  assert.equal(CAT.studioProblems((await STORE.getJSON('config/residencies')).list).length, 5, 'every live one without a studio is named');
});

await t('Airtable down, an empty table or a deleted row: the website keeps working with what it had', async function () {
  down = true;
  await assert.rejects(CAT.refreshResidencies());
  down = false;
  var saved = rows; rows = [];
  await assert.rejects(CAT.refreshResidencies(), /empty/);
  rows = saved.filter(function (r) { return r.id !== 'recLIVE3'; });   /* someone deleted row No. 3 */
  await CAT.refreshResidencies();
  var b = await getList();
  assert.ok(!b.list.some(function (e) { return e.n === 3; }));
  assert.equal(R.expLabel(3), 'Experiment 03 · Theme 3', 'people booked into it keep its name');
  assert.equal(R.expLabel(6), 'Soft circuits on handloom');
});

await t('Slot "Both": one card, a morning group and an afternoon group (seats each), never both for one resident', async function () {
  down = false;
  rows.push(row(9, { fldChltTYF2rkIUAy: 'Skateboarder automata', fldWQtcs4WZrRgXW4: 'Both', fldsTU75laCPJ2uZ2: 2 }));
  await CAT.refreshResidencies();
  var b = await getList(), nine = b.list.filter(function (e) { return e.n === 9; });
  assert.equal(nine.length, 1, 'one card, not two'); assert.equal(nine[0].slot, 'both'); assert.equal(nine[0].taken, 0); assert.equal(nine[0].taken2, 0);
  assert.equal(CORE.inSlot(9, 'am'), true); assert.equal(CORE.inSlot(9, 'pm'), true);
  var am = CORE.TICKETS.experiments.filter(function (e, i) { return CORE.expLive(i + 1) && CORE.expSlot(i + 1) === 'am'; })[0].n;
  var pm = CORE.TICKETS.experiments.filter(function (e, i) { return CORE.expLive(i + 1) && CORE.expSlot(i + 1) === 'pm'; })[0].n;
  function order(x, y, k) { return { buyer: buyer, residents: [{ name: 'Res ' + k, dob: '1990-01-01', email: 'r' + k + '@example.com', phone: '+91 98111111' + (10 + k), experiment: x, experiment2: y }] }; }
  /* the same one in the mornings and the afternoons: refused */
  assert.match(CORE.price(order(9, 9, 1), await STORE.sold()).errors.join(' '), /same Studio Experiment in the mornings and the afternoons/);
  /* two people fill the morning group; the afternoon group still has its 2 seats */
  for (var k = 1; k <= 2; k++) {
    var q = CORE.price(order(9, pm, k), await STORE.sold()); assert.equal(q.errors, undefined);
    var key = STORE.countKey('order_BOTH' + k, q.use); assert.match(key, /\.y/, 'the count key says which seats are afternoons');
    await STORE.setJSON(key, { ref: 'MBC-BOTH' + k });
  }
  assert.match(CORE.price(order(9, pm, 3), await STORE.sold()).errors.join(' '), /\(mornings\) is full/);
  assert.equal(CORE.price(order(am, 9, 3), await STORE.sold()).errors, undefined, 'the afternoon group is open');
  var nine2 = (await getList()).list.filter(function (e) { return e.n === 9; })[0];
  assert.equal(nine2.taken, 2); assert.equal(nine2.taken2, 0);
  assert.deepEqual((await R.studios()).filter(function (s) { return s.n === 9; }).map(function (s) { return s.slot + ':' + s.left; }), ['am:0', 'pm:2'], 'in both pickers on My pass');
  var seats = CORE.residentSeats(await STORE.sold());
  assert.ok(seats.am >= 2 && seats.pm >= 2);
  /* My pass: the slot must be named, and not the one already theirs */
  await STORE.setJSON('pass/P-BOTH0001', { id: 'P-BOTH0001', kind: 'resident', name: 'Ravi', orderId: 'order_Y', experiment: R.expLabel(9), expN: 9, experiment2: '' });
  var r1 = await R.setResidency('P-BOTH0001', 9, 'resident', 'ravi@example.com');
  assert.equal(r1.ok, false); assert.match(r1.message, /Pick it in one of them/);
  var r2 = await R.setResidency('P-BOTH0001', 9, 'resident', 'ravi@example.com', 'pm');
  assert.equal(r2.ok, false); assert.equal(r2.same, true); assert.match(r2.message, /already has .* in the mornings/);
  /* a studio with one "Both" residency is a full pair */
  assert.deepEqual(CAT.studioProblems([{ n: 9, name: 'X', live: true, slot: 'both', cap: 2, studioRec: 'recS', studioName: 'Shed' }]), []);
  /* a count key from before afternoon seats were counted keeps its old form (never counted twice) */
  assert.ok(!/\.y/.test(STORE.countKey('order_OLD', { residents: 1, exp: [1, 0, 0, 1] })));
  assert.ok(!/\.y/.test(STORE.countKey('free_x', Object.assign(CORE.zeroUse(), { beds: 1 }))), 'a free bed key is unchanged');
});

await t('Morning seats / Afternoon seats: a number in a column runs it in that slot, each group its own size; a slot change is reported', async function () {
  /* No. 9 (Slot "Both", Seats 2) gets the new columns: 2 in the mornings, 1 in the afternoons. They win over Slot + Seats. */
  rows = rows.map(function (r) { return r.id === 'recLIVE9' ? row(9, { fldChltTYF2rkIUAy: 'Skateboarder automata', fldWQtcs4WZrRgXW4: 'Both', fldsTU75laCPJ2uZ2: 2, fldJo6zkxEQX4OQZO: 2, flditwEbn146yPenN: 1 }) : r; });
  /* No. 11: Afternoon seats only (no Slot, no Seats) */
  rows.push(row(11, { fldWQtcs4WZrRgXW4: '', fldsTU75laCPJ2uZ2: null, flditwEbn146yPenN: 6 }));
  var c = await CAT.refreshResidencies();
  assert.deepEqual(c.moved, [], 'nothing changed slots yet');
  var nine = (await getList()).list.filter(function (e) { return e.n === 9; })[0];
  assert.equal(nine.slot, 'both'); assert.equal(nine.cap, 2); assert.equal(nine.cap2, 1);
  assert.equal(CORE.capIn(9, 'am'), 2); assert.equal(CORE.capIn(9, 'pm'), 1);
  assert.equal(CORE.expSlot(11), 'pm'); assert.equal(CORE.capIn(11, 'pm'), 6); assert.equal(CORE.inSlot(11, 'am'), false);
  var am = CORE.TICKETS.experiments.filter(function (e, i) { return CORE.expLive(i + 1) && CORE.expSlot(i + 1) === 'am' && i + 1 !== 9; })[0].n;
  function order(x, y, k) { return { buyer: buyer, residents: [{ name: 'Res ' + k, dob: '1990-01-01', email: 'r' + k + '@example.com', phone: '+91 98111111' + (10 + k), experiment: x, experiment2: y }] }; }
  /* the afternoon group has 1 seat: one booking fits, the next is refused */
  var q = CORE.price(order(am, 9, 5), await STORE.sold()); assert.equal(q.errors, undefined);
  await STORE.setJSON(STORE.countKey('order_PM1', q.use), { ref: 'MBC-PM1' });
  assert.match(CORE.price(order(am, 9, 6), await STORE.sold()).errors.join(' '), /\(afternoons\) is full/);
  assert.deepEqual((await R.studios()).filter(function (s) { return s.n === 9; }).map(function (s) { return s.slot + ':' + s.left; }), ['am:0', 'pm:0']);
  var nine2 = (await getList()).list.filter(function (e) { return e.n === 9; })[0];
  assert.equal(nine2.taken2, 1); assert.equal(nine2.cap2, 1);
  /* No. 11 gets a Morning seats number too: it now runs twice, and the change is listed for the admins */
  rows = rows.map(function (r) { return r.id === 'recLIVE11' ? row(11, { fldWQtcs4WZrRgXW4: '', fldsTU75laCPJ2uZ2: null, fldJo6zkxEQX4OQZO: 4, flditwEbn146yPenN: 6 }) : r; });
  c = await CAT.refreshResidencies();
  assert.deepEqual(c.moved, [{ n: 11, name: 'Experiment 011', from: 'pm', to: 'both', cap: 4, cap2: 6 }]);
  /* 0 in both columns, no Slot: not bookable */
  rows = rows.map(function (r) { return r.id === 'recLIVE11' ? row(11, { fldWQtcs4WZrRgXW4: '', fldsTU75laCPJ2uZ2: null, fldJo6zkxEQX4OQZO: 0, flditwEbn146yPenN: 0 }) : r; });
  await CAT.refreshResidencies();
  assert.equal(CORE.expLive(11), false);
});

console.log('\n' + ok + ' checks passed');
