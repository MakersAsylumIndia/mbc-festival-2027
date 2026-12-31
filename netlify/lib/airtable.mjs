/* Copies a paid order into the Airtable base "MBC Festival 2027".
   Needs one Netlify environment variable: AIRTABLE_TOKEN (a personal access token
   with data.records:read + data.records:write on that base). AIRTABLE_BASE_ID is
   optional; it defaults to the base below.

   Columns are addressed by their Airtable field ID, so renaming a column in
   Airtable is safe. Deleting a column, or changing its type, is not.
   Rows are "upserted" (matched on Ref / Pass ID / Key), so if the browser and Razorpay's
   webhook both report the same payment, nothing is written twice. Residents, children and
   day passes are matched on their Pass ID, which is never reused, so two tickets for the
   same email (say, a test one and a real one) never land on one row. */
import crypto from 'node:crypto';
import { TICKETS, oneStudio } from './core.mjs';
import { secret, claimLink } from './passes.mjs';
import { airFetch } from './usage.mjs';   /* fetch(), counted per day */

var BASE = 'appluoInSWbZ7x3uS';
var T = {
  orders:    { id: 'tblf9FMuBJCEz8GBc', ref: 'fld6jDWhPfyD2ipFg', status: 'fldGshaBrhYxgJpZ2', name: 'fldzJRCJLBX2WI4N0', email: 'fld80ycazshUXczvY', phone: 'fldr6ygmZPVSnZUHp',
               pincode: 'fldTpNmDysqBQuBrD', city: 'fldTZxxQJFKhRBRjG', district: 'fldggYNTXYNHIkTD2', state: 'flddt6JAhLG0nw22d', country: 'fldGaNDW3vXmrx4Ya', org: 'fldrDsM0S3u1roPCP',
               subtotal: 'fldsbMNUhD4iqVYIZ', discount: 'fldiCmVlYViWQlzti', coupon: 'fld8KsPebAfnb6AB6', total: 'fldsU5LtPXEYZlezk', items: 'fldyhVLCtuZ8pwmJA', paidAt: 'fld8T2P7o4A2Hxlbu',
               rzpOrder: 'fldeDldr5L6sFpded', rzpPay: 'fldu244hIKH73l82c', via: 'fld7m1JC7Pjtr2xMw', test: 'fldRK4148mnkQ76yW', updates: 'fldXkIjqfVtwKNCjS' },
  residents: { id: 'tblWU1a68c8wWp82Q', name: 'fldl8LY8BRK7l7AWt', order: 'flddo1y0veAXumLG9', dob: 'fldeskWHt5kRcRh3J', email: 'fldDrL2qLS1hIEy9V', phone: 'fld5kdqU9i2VrJ4kl',
               pincode: 'fldaGznbuV3BS7iti', city: 'fldfzLkTZMThV6ZGV', district: 'fldxfAQaNnFnKzwlw', state: 'fldxMb831HVFfRLDT', country: 'fldDPpXjJl2TlYuuc', type: 'fldJztWnMhirVRWyD',
               res: 'fld0TYNCi3z9plL9L', res2: 'fldpCOrL2nbA5aUAa', cancelled: 'fldqM6ykTjm6zGWTx', meal: 'fld3f0byWZJ123sG7', stay: 'fldpXggub2FDdDV1S', test: 'fldLQl02AaNzJotQu',
               pass: 'fldhtxmsEWqG9SorB', claim: 'fldGurrhDvjI5RNHk', claimedAt: 'fldYqmUPm0ILxx2pS' },
  children:  { id: 'tblytutbQKIa8qDcb', name: 'fldYqkjGkoG6BsEe0', order: 'fldtxt4nzq2t3yJDj', dob: 'fldvBhM7pLGmwVRBv', meal: 'fld1rJ9ZYnaIcu3l4', stay: 'fldOUcvUrS8XUgw0O', cancelled: 'fldWyKySChkZZbzp7', test: 'fldidhbWBK0C95cfn', pass: 'fldfswJoEjFSDf46a' },
  dayPasses: { id: 'tblHQ4dRMJ5HI8J2Q', name: 'fldmvnqmI1NLLEFLT', order: 'fldt9zXzfr9PaaoUP', day: 'fldfVVq174T4Fze0J', cancelled: 'fldhwSLQpc8VNEPFn', email: 'fldA9PAxRz7u5a4Lj', phone: 'fldZDkkmmLuC0JUnh', test: 'fldRqsr2QTxLMzgaS',
               pass: 'fldOQUW3DUbFNSgle', claim: 'fldxdffIs1G1TxDQB', claimedAt: 'fld8CLfmIXQf1zi58' },
  checkins:  { id: 'tblUoPppFfiQMsWe5', key: 'fldutecTeW7KRFB7e', pass: 'fldUkRjSDfgZG56vz', name: 'fldXkmaCWZyRL3so7', kind: 'fldZlf5iArZkNswnL', ref: 'fldXobuXqnNQLKIqm',
               point: 'fldxLDqxaXS2mWEP9', day: 'fld8S5kdzrlWoFXk4', at: 'fldCcdu9mmEd72ip9', by: 'flddTbyWsqSWoi1pB', cover: 'fldf6FL7363r3Kn85', paid: 'fldEocU9bpZ9k5wDs', method: 'fldQ7DtuHZaXpzNjF', test: 'fld6MDFT7CjCsM5Fm' },
  /* the Studio Experiments on the website; Residents → Morning residency (res) and Afternoon residency (res2)
     link to these rows. Morning seats / Afternoon seats: a number in a column = it runs in that slot
     (both filled = twice, two groups). Rows with neither still use Slot + Seats. */
  live:      { id: 'tbl3tzBzNBXfmwvGW', slot: 'fldWQtcs4WZrRgXW4', name: 'fldChltTYF2rkIUAy', n: 'flddc2bKUqAHGfVod', status: 'fldgnXlT7tFrqQpNo', theme: 'fldrBJYcQOBdwXNFQ', seats: 'fldsTU75laCPJ2uZ2', amSeats: 'fldJo6zkxEQX4OQZO', pmSeats: 'flditwEbn146yPenN',
               desc: 'fldlIKUgarYGGhHUZ', leads: 'fldYkPobxgFHZLqAH', photos: 'fldQVu2RWcwZnmCGN', alt: 'fldgtSQOOZBi9FC3K', venue: 'fldMVJr2Su99SRewo', km: 'fldSiaj2BpCAQZIE8',
               teens: 'fldAEnCXL3YoFWQjn', prereq: 'fldXKq9N5p4GPQ2XH', bring: 'flda7NwJW1nrRQXAx', icon: 'flda20VeAhyNKTj8E', x: 'fldbBrjBDZauzUMNN', y: 'fld1HZZ0XmfAYgOfR', hostPhoto: 'fldpF3TNIlgKtgrIo',
               appHost: 'fldPeqj2FMSq2mPId', appHostPhoto: 'fldUXJEpLPcxfiDHC', appPhotos: 'fldrh5KSUNOkEcN6u',
               outcome: 'fldn1MpdbgeATi6oK', bio: 'fldPJXwrzg8FipOD7', links: 'fldLPD5UdFS0F3nnk',
               appOutcome: 'fldTxHFOxhEn7Zlfl', appBio: 'fldX6w2rV04il3qla', appLinks: 'fldkS9GaJKoqjg9lI', appAbout: 'fldFWI2s8RuqStSxT',
               /* YouTube / Vimeo links: the team's, else the proposal's (a lookup) */
               videoLinks: 'fldR078yO4Kb4Rvjd', appVideoLinks: 'fld2ObAwLh4ZE1L7x', webLink: 'fldg28CWqDWKYBDK8',
               /* the studio (a linked Space offers row): only these four are read; never its address or contact */
               studioName: 'fldyY06e33Xr8H5Sg', studioDesc: 'fldFiojP101w5Vlqn', studioFac: 'fld5XJKynmdrYurCU', studioPhotos: 'fld9G3i3cDUIQOC7X',
               /* from the application: its Co-hosts text (read only for names, links and lines: never shown whole) and Co-host photos */
               coHosts: 'fldmzT4aUgcytQPzQ', coHostPhotos: 'fldXidMsWDEbUkSwt' },
  /* the speakers on the website (speakers.html); fields ending in "app" come from the linked Speaker application */
  speakers:  { id: 'tblpbw7fcmfxcXZCU', name: 'fldp3Ww3FWF3y3Gcb', n: 'fld59yD9klMSUztJr', status: 'flddx2xVxWmjEJPuz', order: 'fldcPYC2T52iCtmZS', role: 'fldVp7bxJ3fyLBIK3', org: 'fld39vLBMnF6o3NnF',
               title: 'fld7UfOedRQnCSTro', talk: 'fldxDsSA6C7aouIxZ', bio: 'flddaXDstHdXGzVBu', photo: 'fldhFR5YMrVXin6BR', links: 'fldsZ5r9mxJvjVXcu', day: 'fldpZL6ZOESat4ULQ', time: 'fldjsWIoTG0jjQq31',
               nameApp: 'fld5JaLQU0lpOrHoP', bioApp: 'fld2jwcr4nVtZI6m2', photoApp: 'fldJeAcUKG3pvaVSJ', linksApp: 'fldQsMlRf744j5doL', topicApp: 'fldnuO9S5ssMYLZhY', orgApp: 'fldJj5Ij72yRoTxYZ', whyApp: 'fldaR5ICJwQEQBRlR' },
  /* "People of the Festival" cards on the home page (lib/people.mjs). No email or phone fields, on purpose. */
  people:    { id: 'tblrh5hp1eIunViVL', name: 'fldFDzAoCoP1ZzXS3', photo: 'fldstDbo8kYKLNIgK', title: 'fld2nfSKwV1Br32qM', link: 'fld6qHTZnw3DYVISP', role: 'flduRqeJ1SWiXTYJr', show: 'flds3ABXLWSjFvPyx', order: 'fldJ2d0580mjB78Uk' },
  /* "Live Partners": the partner logos on the home page (lib/partners.mjs). Name and Link fall back to the linked Partner enquiry. */
  coupons:   { id: 'tbl1GO5kfBDOrdG0E', code: 'fldD2okjahpCFjMgf', label: 'fldNdj2LcrOFUJQcg', pct: 'fld669PyxAkfTcO4Y', active: 'fld9Z7zqlwqOBuJpQ', limit: 'fldrJWrdRhKQcnIzq', usedOn: 'fldPAwWRsOVax2GKQ', times: 'fld3tW5tSjOZ4G5LU' },
  partners:  { id: 'tblk6ePMdebgbn70I', view: 'viwbgZ88znl9itJ9N', name: 'flddmwKwobH5wrcR9', light: 'fldk5cTuldMVLOY9V', dark: 'fldxQiqWTnwa76gxT', link: 'fldEqanlZR8QaD0kH', category: 'fldjKUIAe5dGNSAbO',
               show: 'fldtX7497hhDr9lX8', orgApp: 'fldEb3J9IkJKAzaXr', siteApp: 'fld7T5FlnYG6p2zdb' },
  /* Studio Experiment proposals from apply.html, for the team to review */
  apps:      { id: 'tblxCtDMU7mrKcwAq', title: 'fldWcuftQxbzHzFx7', status: 'fld6n7LuneBKmT6Rd', name: 'fldnmGvk3GzeN8XpO', email: 'fldBlC3udQ3bAN5U3', phone: 'fldRlqKqgAO8oLFnf',
               links: 'fldmFnoigjtgwWjSU', bio: 'fldzRU2lFRIbVTpqf', hostPhoto: 'fld48r6gpIoKT3DOD', about: 'fldFJyebSBauM7grQ', ranBefore: 'fldFpOLrAnHdEgueJ', before: 'fldp8jOdo6IxhiTl2',
               seats: 'fldKEm7JFvcl4gztO', minSeats: 'fldEdSya7RN5q2H7x', outcome: 'fldgqTZrp7mEC5zuG', slotPref: 'fldiqzpzRlpcR3CIU', minAge: 'fldg10YFrFW3cmYjC', workPhotos: 'fldDdqTlbiwpbFITx',
               space: 'fldPcmZE5QL55ZKYx', spaceWhere: 'fldNMYjbu6GJRIlmI', spaceAbout: 'fldSI5mM8uoUFES2w', at: 'flduCFrAlRoTmanRs', appId: 'fldjNtkXZpr4ZLBST', photos: 'fld0v9ua1CVZUrYV2' },
  /* studios offered from host.html, or with a residency proposal (apply.html), for the team to review */
  spaces:    { id: 'tblG1ToKrkIqtA06a', name: 'fld47hqB7atsM52th', status: 'fldT89QSECRpdj6WR', offerId: 'fldigw5lruQ7IPKff', at: 'fldO1N4ueBeqJAHm5', address: 'fld2Nt0y1n1czgUoi',
               pin: 'fldt6HP4RNSyfZ7BW', mapLink: 'fld3bPLWBUd21I6Dn', lat: 'fldB5zdEyarMeQVOX', lng: 'fldJVBb6OE3h4luOs', desc: 'fldYBb6RQPjgT3BQH', capacity: 'fld7Z7uftzRXstGWS',
               facilities: 'fldT4Cl5KqpD2t4tJ', equipment: 'fldsrLtzMj5MxeEo8', contact: 'fldMUsaGBp5hO7IXi', role: 'fldDiPIAkYBZpcExJ', email: 'fldaOp9bR4Zo3mvsS', phone: 'fldIo6WueCN814TQG',
               photos: 'fldq65BQyGxRhqCDS', expected: 'fldIXK5dLodcjk1Va', application: 'fldsz3KyQ5apeMCrl' }
};

export function configured() { return !!process.env.AIRTABLE_TOKEN; }

/* PATCH with performUpsert: creates the row, or updates the one that matches */
async function upsert(table, mergeOn, rows) {
  var out = [];
  for (var i = 0; i < rows.length; i += 10) {          /* Airtable takes 10 rows per call */
    var r = await airFetch('https://api.airtable.com/v0/' + (process.env.AIRTABLE_BASE_ID || BASE) + '/' + table, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer ' + process.env.AIRTABLE_TOKEN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ performUpsert: { fieldsToMergeOn: mergeOn }, typecast: true, returnFieldsByFieldId: true,
        records: rows.slice(i, i + 10).map(function (f) { return { fields: f }; }) })
    });
    /* keep only Airtable's error type: the rest of its answer can repeat names and emails */
    if (!r.ok) { var e = await r.json().catch(function () { return {}; }); throw new Error('Airtable ' + r.status + ' ' + String((e.error && (e.error.type || e.error)) || '').slice(0, 60)); }
    out = out.concat((await r.json()).records);
  }
  return out;
}

/* Write one paid order (from Netlify Blobs) to Airtable. Throws if Airtable says no. */
export async function pushOrder(rec) {
  var O = T.orders, R = T.residents, C = T.children, D = T.dayPasses, b = rec.buyer;
  var exps = TICKETS.experiments, days = {};
  TICKETS.festival.forEach(function (f) { days[f.id] = f.label; });
  var test = !!rec.test;

  var o = {};
  o[O.ref] = rec.ref; o[O.status] = rec.status === 'cancelled' ? 'Cancelled' : rec.flags && rec.flags.length ? 'Needs check' : rec.partly ? 'Partly cancelled' : 'Paid';
  /* the date a person's pass was cancelled (on its own, or with the whole order); empty = it works */
  function off(x) { var at = x.cancelled || (rec.status === 'cancelled' && rec.cancelled && rec.cancelled.at); return at ? String(at).slice(0, 10) : null; }
  o[O.name] = b.name; o[O.email] = b.email; o[O.phone] = b.phone;
  o[O.pincode] = b.pincode || ''; o[O.city] = b.city || ''; o[O.district] = b.district || ''; o[O.state] = b.state || ''; o[O.country] = b.country || ''; o[O.org] = b.org || '';
  o[O.subtotal] = rec.subtotal; o[O.discount] = rec.discount || 0; o[O.coupon] = rec.coupon ? rec.coupon.code : ''; o[O.total] = rec.total;
  o[O.items] = rec.lines.map(function (l) { return l.qty + ' × ' + l.label + ' @ ₹' + l.each + (l.names && l.names.length ? ': ' + l.names.join(', ') : ''); }).join('\n');
  o[O.paidAt] = rec.paidAt; o[O.rzpOrder] = rec.orderId || ''; o[O.rzpPay] = rec.paymentId || ''; o[O.via] = rec.confirmedBy || '';
  o[O.test] = test; o[O.updates] = !!rec.updates;
  var orderId = (await upsert(O.id, [O.ref], [o]))[0].id;

  var link = [orderId];
  if (rec.residents.length) await upsert(R.id, [R.pass], rec.residents.map(function (p) {
    var f = {}, e = exps[p.experiment - 1], e2 = exps[p.experiment2 - 1];
    f[R.name] = p.name; f[R.order] = link; f[R.dob] = p.dob; f[R.email] = p.email; f[R.phone] = p.phone;
    f[R.pincode] = p.pincode || ''; f[R.city] = p.city || ''; f[R.district] = p.district || ''; f[R.state] = p.state || ''; f[R.country] = p.country || '';
    f[R.res] = e && e.rec ? [e.rec] : []; f[R.res2] = e2 && e2.rec ? [e2.rec] : []; f[R.meal] = !!p.meal; f[R.stay] = !!p.stay; f[R.test] = test; f[R.cancelled] = off(p);
    f[R.type] = oneStudio(p) ? 'One Studio Experiment' : 'Two Studio Experiments';
    if (p.pass) { f[R.pass] = p.pass; if (secret()) f[R.claim] = claimLink(p.pass); }
    return f;
  }));
  if (rec.children.length) await upsert(C.id, [C.pass], rec.children.map(function (k) {
    var f = {}; f[C.name] = k.name; f[C.order] = link; f[C.dob] = k.dob; f[C.meal] = !!k.meal; f[C.stay] = !!k.stay; f[C.test] = test; f[C.cancelled] = off(k);
    if (k.pass) f[C.pass] = k.pass;
    return f;
  }));
  if (rec.dayPasses.length) await upsert(D.id, [D.pass], rec.dayPasses.map(function (d) {
    var f = {}; f[D.name] = d.name; f[D.order] = link; f[D.day] = days[d.day] || d.day; f[D.email] = d.email; f[D.phone] = d.phone; f[D.test] = test; f[D.cancelled] = off(d);
    if (d.pass) { f[D.pass] = d.pass; if (secret()) f[D.claim] = claimLink(d.pass); }
    return f;
  }));
  return orderId;
}

/* "Claimed at" on the Residents / Day passes row, matched on Pass ID */
export async function pushClaim(pass) {
  if (!configured() || (pass.kind !== 'resident' && pass.kind !== 'day')) return;
  var X = pass.kind === 'day' ? T.dayPasses : T.residents, f = {};
  f[X.pass] = pass.id; f[X.claimedAt] = pass.claimedAt;
  await upsert(X.id, [X.pass], [f]);
}
/* the residencies picked on My pass (or changed by the team): the row is matched on Pass ID.
   Both slots are sent; an empty one stays empty. */
export async function pushResidency(pass) {
  if (!configured()) return;
  var e = TICKETS.experiments[(pass.expN || 0) - 1], e2 = TICKETS.experiments[(pass.expN2 || 0) - 1];
  var f = {}; f[T.residents.pass] = pass.id;
  f[T.residents.res] = pass.experiment && e && e.rec ? [e.rec] : [];
  f[T.residents.res2] = pass.experiment2 && e2 && e2.rec ? [e2.rec] : [];
  await upsert(T.residents.id, [T.residents.pass], [f]);
}
/* every resident's pass ID and residencies (the linked Live residencies rows) as Airtable has
   them (the team changes residencies there). Returns [{ pass, rec, rec2 }]: rec the morning one,
   rec2 the afternoon one; '' = none. */
export async function residentExps() {
  var out = [], offset = '', R = T.residents;
  do {
    var u = 'https://api.airtable.com/v0/' + (process.env.AIRTABLE_BASE_ID || BASE) + '/' + R.id + '?returnFieldsByFieldId=true&pageSize=100&fields%5B%5D=' + R.pass + '&fields%5B%5D=' + R.res + '&fields%5B%5D=' + R.res2 + (offset ? '&offset=' + encodeURIComponent(offset) : '');
    var r = await airFetch(u, { headers: { Authorization: 'Bearer ' + process.env.AIRTABLE_TOKEN } });
    if (!r.ok) throw new Error('Airtable ' + r.status);
    var d = await r.json();
    (d.records || []).forEach(function (x) {
      var v = x.fields[R.res], v2 = x.fields[R.res2];
      if (x.fields[R.pass]) out.push({ pass: x.fields[R.pass], rec: (Array.isArray(v) && v[0]) || '', rec2: (Array.isArray(v2) && v2[0]) || '' });
    });
    offset = d.offset || '';
  } while (offset);
  return out;
}
/* contact change by the buyer: the row is matched on Pass ID */
export async function pushContact(pass) {
  if (!configured() || (pass.kind !== 'resident' && pass.kind !== 'day')) return;
  var X = pass.kind === 'day' ? T.dayPasses : T.residents, f = {};
  f[X.pass] = pass.id; f[X.email] = pass.email; f[X.phone] = pass.phone;
  await upsert(X.id, [X.pass], [f]);
}
/* one row per pass per checkpoint per day (founder beds: per event) */
export async function pushCheckin(pass, day, point, use) {
  if (!configured()) return;
  var K = T.checkins, f = {};
  f[K.key] = pass.id + ' · ' + (point.once ? 'event' : day) + ' · ' + point.id + (point.slot ? '-' + point.slot : ''); f[K.pass] = pass.id; f[K.name] = pass.name;
  f[K.kind] = { resident: 'Resident', child: 'Child', day: 'Day pass', role: 'Role pass' }[pass.kind]; f[K.ref] = pass.ref;
  f[K.point] = point.label; f[K.day] = day; f[K.at] = use.at; f[K.by] = use.by;
  f[K.cover] = 'Pass';
  f[K.test] = !!pass.test || !!use.practice;   /* a practice scan in test mode; a real one later overwrites it */
  await upsert(K.id, [K.key], [f]);
}

/* ---------- every form (site/forms-config.js → submit-form.mjs) ----------
   For each form: its table, the column for each answer (by the field's k in forms-config.js),
   and the columns every form has (Ref, Status, Received). photos: kind → attachment column;
   expected: the "Photos expected" column. A map answer (place) fills four columns.
   values: answers spelled differently in Airtable. also: a second row this form makes in
   another form's table, when an answer says so (a residency host who has a space: the space
   goes to Space offers too, linked to the proposal). */
var A = T.apps, S = T.spaces;
export var FORM_TABLES = {
  apply: { id: A.id, ref: A.appId, status: A.status, at: A.at, expected: A.photos, edited: 'fldryPtD3xdfX2lvN',
    photos: { host: A.hostPhoto, work: A.workPhotos, cohost: 'fldtfqKuGbK3EQaK8' },
    values: { ranBefore: { 'Yes': true, 'No, it’s new': false }, space: { 'No, I need one': 'No', 'Not sure yet': 'Not sure' },
      slotPref: { 'Mornings (9 AM–1 PM)': 'Mornings', 'Afternoons (2:30–6:30 PM)': 'Afternoons', 'Either works': 'Either works', 'Both: run it twice, with a morning group and an afternoon group': 'Both' } },
    cols: { name: A.name, email: A.email, phone: A.phone, links: A.links, videoLinks: 'fldO4o0gxfsACm6p3', bio: A.bio, title: A.title, about: A.about, ranBefore: A.ranBefore, slotPref: A.slotPref,
      before: A.before, minSeats: A.minSeats, seats: A.seats, outcome: A.outcome, space: A.space, spaceNotes: A.spaceAbout },
    also: { form: 'host', when: { k: 'space', in: ['Yes'] }, link: S.application, as: { contact: 'name' }, fixed: { role: 'Studio Experiment host' } },
    /* Co-hosts: one block each, a blank line between: "name · email · phone", then "Links: …" and
       "About: …" when they gave them (coHostsOf reads it back). Co-host photos: file names
       cohost-<picTag(email)>-<ref>. Skills needed: "skill — level", one per line.
       Bring along: one item per line. Minimum age: 13+ if the host ticked "open to 13–17", else 18+.
       (Co-hosts get a host pass each once the residency is Live: rolepasses.mjs.) */
    derived: ['coHosts', 'skills', 'bring', 'minAge'],
    derive: function (d, f) {
      f.fldksj59IF0Hjlave = (d.coHosts || []).map(function (p) {
        var l = [[p.name, p.email, p.phone].filter(Boolean).join(' · ')];
        if ((p.links || []).length) l.push('Links: ' + p.links.join(' '));
        if (p.bio) l.push('About: ' + String(p.bio).replace(/\s*\n+\s*/g, ' '));
        return l.join('\n');
      }).join('\n\n') || null;
      f.fldK18FJ8PX1PztT6 = (d.skills || []).map(function (s) { return s.skill + ' — ' + s.level; }).join('\n') || null;
      f.fldSBV8X6WDX3Epwc = (d.bring || []).join('\n') || null;
      f[A.minAge] = (d.minAge || []).length ? '13+' : '18+';
    } },
  host: { id: S.id, ref: S.offerId, status: S.status, at: S.at, expected: S.expected, edited: 'fldJBgjXkshuD3UEq',
    photos: { space: S.photos },
    cols: { spaceName: S.name, spaceDesc: S.desc, capacity: S.capacity, place: { lat: S.lat, lng: S.lng, link: S.mapLink, pin: S.pin }, address: S.address,
      facilities: S.facilities, equipment: S.equipment, contact: S.contact, role: S.role, email: S.email, phone: S.phone } },
  nominate: { id: 'tblQGiVOpJ1EexxpN', ref: 'fldaloVqjiWo0JE1m', status: 'fldUYx08uLX3jRDS6', at: 'fld9b0pXBKaIM8Rb2', expected: 'fldLiZBc1ujmDKNAs', edited: 'fldDp0MCpQUoGVWyF',
    photos: { project: 'fldbF1pKuMHAqnTIh' },
    cols: { category: 'fldbLvHk17W9J5BK4', by: 'fldLtRghvAugrndYm', email: 'fld5LFBKMVxzUIjjq', phone: 'fldTW91I6dBijIMHS', own: 'fldcgN3NSIn3x5Dt3', name: 'fldWGUHmZ2QqWXom7',
      desc: 'fldE8QhSfXExDzwYn', problem: 'flda37Brofe3l0I6c', open: 'fldXUllTHgrUQhy3i', source: 'fldDrwD1WbzQu2Fzc', link: 'fldGKQVtx86YguACa', stage: 'fld0U0p8biUUXDmKk', impact: 'fldNyQWzVDvoU1ISy' },
    /* the makers: someone else's project → the first one is the lead maker (their own columns,
       and their role pass); one's own project → the sender is maker 1. Maker(s) holds the names
       only (it is shown on the Maker Awards page); Maker contacts has everyone's details for the team. */
    derived: ['makers', 'team'],
    derive: function (d, f) {
      var mine = /^yes/i.test(d.own || ''), all = mine ? [{ name: d.by, email: d.email, phone: d.phone }].concat(d.team || []) : (d.makers || []), lead = mine ? null : all[0];
      f.fldAm54APMx5QNXIV = lead ? lead.name : null; f.fldtgty16PSMRRiwU = lead ? lead.email : null; f.fldaKeBg5fg2qG6l4 = lead ? lead.phone : null;
      f.fldSGOV6YuuAus3LU = all.map(function (p) { return p.name; }).filter(Boolean).join('\n') || null;
      f.fldsqzwfsrH31gh2V = all.map(function (p) { return [p.name, p.email, p.phone].filter(Boolean).join(' · '); }).join('\n') || null;
    } },
  speak: { id: 'tblIOYScBQUuapMCs', ref: 'flddep40a429048TF', status: 'fldu5T0Upg7VnjvUk', at: 'fldEUn3T1yKsBGdhA', expected: 'fldiN5sSEDfisMh1q', edited: 'fldexblKHS6HwQKCf',
    photos: { speaker: 'fldiWfCUxgZ66eMYZ' },
    cols: { name: 'fldidgziFT559GWyL', email: 'fldr13YYMymVyb8pZ', phone: 'fldL6ErMIrt19iM7B', links: 'fldgZr5YeZ8gdMZwc', bio: 'fldQ5m49WAjA3VYxQ', org: 'fldydtfjGGCoi9Nh4',
      topic: 'fld3Ci416wwOBCT8j', fit: 'fld9pWqjCa98OquZK', why: 'fldAjj9rzwSenz2c3' } },
  /* Maker Market stalls (market.html); the pay link and payment columns are in MKT below */
  market: { id: 'tblOj5E0vJRt6Vfax', ref: 'fldC12kXgJhi2PE6g', status: 'fldqOUpUUUpw0R2ms', at: 'fld8RavCwU4RqfTJZ', expected: 'fldTxpXdRepSntxNC', edited: 'fldMVXu5bdD3ja9ew',
    photos: { logo: 'fldNhUZsWPok56RES', products: 'fldg5yZxZEDJ9nuHz' },
    cols: { name: 'fldmE8CE5qIIWYHu1', email: 'fldERjipdiBbraVZ7', phone: 'fldfpUuuINsxYfQBh', stallName: 'fldkpkRYpk92vAAu4', brand: 'fldvIdhZa5jCM9tXn', legal: 'fldaKfCTOx6p7VmTc',
      gstin: 'fldQVIRTQaMsw9Gkk', links: 'fldaK9ZtANZvCzBTW', category: 'fldkf2B4KeojLFFFr', products: 'fldjWGwlj8QOZFMfv', prices: 'fldH32G6LAfoIf68B', days: 'fldtvgnNT5OlOYBhZ',
      notes: 'fldoxpUc0x9gr0ri6', helper: 'fldqNjcMnZRPk1iCR', helperName: 'fldObO2LWFReuSZgW', helperEmail: 'fldrtPkMLHpv55F5H', helperPhone: 'fldvfyfJ6l3GOnVCK' } },
  volunteer: { id: 'tblwHNfwhBTw8VwND', ref: 'fldyoXHfWwLH7ScGg', status: 'fldNmGX9s24ji8H9c', at: 'fldpx4vUhmwNLmhCP', edited: 'fldmPnIp64EwwOaX5',
    cols: { name: 'fldDWFOyYuc7luPYV', email: 'fldHqoMyFRAHUW9dD', phone: 'fldnK7uWUKl6boqbg', age: 'fld61ivbi1mQo2xh0', does: 'fldRwlgpjnyjiP7EF',
      school: 'fldi28d6fvdZMxcff', org: 'fldqX0bx04Bis3Ia2', other: 'fldMFglV07G5VVAEN', why: 'fldmniK6XWJEFg5s9', interest: 'fld2fyjzE7HgHd2od' } },
  partner: { id: 'tblp8arQuenqcZwbl', ref: 'fldrnwVxK0YCd20Jb', status: 'fld4P2eqAbky7eJZk', at: 'fldvx8kkC5RFXQ98f', edited: 'fldKv1SXNC3HQeoCX',
    cols: { contact: 'fldUIPC3hwQZnq4Xh', role: 'fldq4HLLhQx5DO9Cn', email: 'flduRoi6sQgCjV7AZ', phone: 'fld3KI8LaFB6hXk2q', org: 'fldTOOmh15Ui1O3JV',
      site: 'fldyYif5OIQmYhxDJ', about: 'fldvZ5KFgNWXwi6rs', links: 'fldHCJThl6cgBMnB8', amount: 'fldjhC8gF56vJwepP', why: 'fldEahU8FOcQVXgaY' } }
};
/* a new row (matched on Ref, so a retry doesn't add a second one). data: forms-config check().data;
   photos: check().photos (kind → count; only this table's kinds are counted); extra: more columns.
   edited: set when the person changed their answers later (from My pass): the row (found by
   Ref) gets the new answers and the time in Edited; its Status and Received stay as they are. */
export async function pushForm(key, ref, at, data, photos, extra, edited) {
  var X = FORM_TABLES[key], f = {};
  f[X.ref] = ref;
  if (edited) f[X.edited] = edited; else { f[X.status] = 'New'; f[X.at] = at; }
  Object.keys(X.cols).forEach(function (k) {
    var v = data[k], col = X.cols[k], tr = X.values && X.values[k];
    if (typeof col === 'object') {   /* a map answer */
      v = v || {};
      f[col.lat] = v.lat != null ? v.lat : null; f[col.lng] = v.lng != null ? v.lng : null; f[col.link] = v.link || null;
      f[col.pin] = v.lat != null ? 'https://www.google.com/maps?q=' + v.lat + ',' + v.lng : null;
      return;
    }
    if (tr && Object.prototype.hasOwnProperty.call(tr, v)) v = tr[v];
    f[col] = Array.isArray(v) ? (v.length && typeof v[0] === 'string' && /^https?:/.test(v[0]) ? v.join('\n') : v) : v === '' || v === undefined ? null : v;
  });
  if (X.expected) { var n = 0; Object.keys(X.photos || {}).forEach(function (k) { n += (photos && photos[k]) || 0; }); f[X.expected] = n; }
  if (X.derive) X.derive(data, f);
  if (extra) Object.keys(extra).forEach(function (c) { f[c] = extra[c]; });
  return (await upsert(X.id, [X.ref], [f]))[0].id;
}

/* Once the team has listed an answer, the person can't change it any more (submit-form ?edit=,
   my-form): a proposal or a space linked from a row in Live residencies (Application / Studio),
   a speaker application linked from Live speakers, a nomination ticked "Show on website".
   Columns on the form's own row, read fresh from Airtable each time (a link can be added at
   any moment). */
export var LISTED = {
  apply:    { col: 'fldvWXFwwjyXXUxbR', why: 'the team has made it into a Studio Experiment' },
  host:     { col: 'fldz0haSANnOKPM60', why: 'the team has made it the studio of a Studio Experiment' },
  speak:    { col: 'fldh9Dpq10zpEXu6S', why: 'the team has added you to the speakers' },
  nominate: { col: 'fldJj4CUzOajXeSPT', why: 'the team has listed it on the Maker Awards page' },
  /* a stall: once approved (the fee is worked out from the days asked for) */
  market:   { col: 'fldqOUpUUUpw0R2ms', is: ['Approved', 'Paid', 'Approved-Free'], why: 'the team has approved your stall' }
};
async function oneRow(table, rec) {
  var r = await airFetch('https://api.airtable.com/v0/' + (process.env.AIRTABLE_BASE_ID || BASE) + '/' + table + '/' + rec + '?returnFieldsByFieldId=true',
    { headers: { Authorization: 'Bearer ' + process.env.AIRTABLE_TOKEN } });
  if (r.status === 404) return null;   /* the team deleted the row */
  if (!r.ok) throw new Error('Airtable ' + r.status);
  return (await r.json()).fields || {};
}
/* rows: [{ form, rec }] (the answer's row, and its Space offers row if it has one).
   → '' (still changeable) or why it's locked. Throws if Airtable can't be asked. */
export async function listedWhy(rows) {
  for (var i = 0; i < rows.length; i++) {
    var L = LISTED[rows[i].form]; if (!L || !rows[i].rec) continue;
    var f = await oneRow(FORM_TABLES[rows[i].form].id, rows[i].rec), v = f && f[L.col];
    if (L.is ? L.is.indexOf(text(v)) >= 0 : v === true || (Array.isArray(v) && v.length)) return L.why;
  }
  return '';
}
/* a proposal no longer offers its space: the Space offers row stays (for the record) but is
   marked so nobody plans anything there */
export var WITHDRAWN = 'Withdrawn by host';
export async function withdrawSpace(ref, edited) {
  var S = FORM_TABLES.host, f = {};
  f[S.ref] = ref; f[S.status] = WITHDRAWN; f[S.edited] = edited;
  return (await upsert(S.id, [S.ref], [f]))[0].id;
}

/* one photo straight into the row's attachment field (Airtable keeps it; up to 5 MB).
   kind: any photos kind in FORM_TABLES (host / work: Residency applications, space: Space
   offers, project: Award nominations, speaker: Speaker applications) */
var PHOTO_FIELD = {};
Object.keys(FORM_TABLES).forEach(function (k) { var p = FORM_TABLES[k].photos || {}; Object.keys(p).forEach(function (kind) { PHOTO_FIELD[kind] = p[kind]; }); });
export async function uploadAppPhoto(recordId, kind, bytes, contentType, filename) {
  var field = PHOTO_FIELD[kind];
  if (!field) throw new Error('unknown photo kind');
  var r = await airFetch('https://content.airtable.com/v0/' + (process.env.AIRTABLE_BASE_ID || BASE) + '/' + recordId + '/' + field + '/uploadAttachment', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + process.env.AIRTABLE_TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ contentType: contentType, filename: filename, file: Buffer.from(bytes).toString('base64') })
  });
  if (!r.ok) { var e = await r.json().catch(function () { return {}; }); throw new Error('Airtable ' + r.status + ' ' + String((e.error && (e.error.type || e.error)) || '').slice(0, 60)); }
}

/* ---------- Live residencies: the Studio Experiments on the website ---------- */

/* every row, as the website needs it (catalog.mjs turns these into the list). Photos are
   Airtable attachments: { id, url, type, size, large } (url and large expire after a few hours). */
function photos(v) {
  return (Array.isArray(v) ? v : []).filter(function (a) { return a && a.id && /^image\//.test(a.type || ''); }).map(function (a) {
    var th = a.thumbnails || {};
    return { id: a.id, url: a.url, type: a.type, size: +a.size || 0, large: th.full ? th.full.url : th.large ? th.large.url : '', name: String(a.filename || '') };
  });
}
/* the video clips among the same attachments (MP4, MOV or WebM): { id, url, type, size, name } */
var CLIP = /^video\/(mp4|quicktime|webm)$/;
function clips(v) {
  return (Array.isArray(v) ? v : []).filter(function (a) { return a && a.id && CLIP.test(a.type || ''); }).map(function (a) {
    return { id: a.id, url: a.url, type: a.type, size: +a.size || 0, large: '', name: String(a.filename || '') };
  });
}
function text(v) { return v == null ? '' : Array.isArray(v) ? v.join(', ') : typeof v === 'object' ? (v.name || '') : String(v); }
/* long text, possibly looked up from a linked row (a list): paragraphs kept apart */
function long(v) { return Array.isArray(v) ? v.map(text).filter(Boolean).join('\n\n') : text(v); }
/* a list of names, however Airtable nests a looked-up list */
function list(v) { return (Array.isArray(v) ? v : v ? [v] : []).reduce(function (o, x) { return o.concat(Array.isArray(x) ? list(x) : [text(x)]); }, []).filter(Boolean); }
/* every row of a table (by field ID) */
/* view: give one to get the rows in that view's order */
async function allRows(table, view) {
  var out = [], offset = '';
  do {
    var u = 'https://api.airtable.com/v0/' + (process.env.AIRTABLE_BASE_ID || BASE) + '/' + table + '?returnFieldsByFieldId=true&pageSize=100' + (view ? '&view=' + view : '') + (offset ? '&offset=' + encodeURIComponent(offset) : '');
    var r = await airFetch(u, { headers: { Authorization: 'Bearer ' + process.env.AIRTABLE_TOKEN } });
    if (!r.ok) throw new Error('Airtable ' + r.status);
    var d = await r.json();
    out = out.concat(d.records || []);
    offset = d.offset || '';
  } while (offset);
  return out;
}
export async function liveResidencyRows() {
  var L = T.live, out = [];
  (await allRows(L.id)).forEach(function (x) {
    var f = x.fields || {}, n = +f[L.n];
    if (!(n >= 1)) return;
    /* Morning seats / Afternoon seats: a number above 0 = it runs in that slot; both = two groups (cap: the
       morning group's seats, cap2 the afternoon group's). Neither filled: the old Slot + Seats columns. */
    var am = Math.max(0, Math.floor(+f[L.amSeats] || 0)), pm = Math.max(0, Math.floor(+f[L.pmSeats] || 0)), slot, cap, cap2 = 0;
    if (am || pm) { slot = am && pm ? 'both' : am ? 'am' : 'pm'; cap = am || pm; if (am && pm) cap2 = pm; }
    else { slot = { Morning: 'am', Afternoon: 'pm' }[text(f[L.slot])] || (/^both\b/i.test(text(f[L.slot])) ? 'both' : ''); cap = +f[L.seats] || 0; if (slot === 'both') cap2 = cap; }
    out.push({ rec: x.id, n: n, slot: slot, name: text(f[L.name]).trim(), status: text(f[L.status]) || 'Draft', theme: text(f[L.theme]).trim(), cap: cap, cap2: cap2, teens: f[L.teens] === true,
      desc: text(f[L.desc]), leads: text(f[L.leads]), venue: text(f[L.venue]), km: text(f[L.km]), prereq: text(f[L.prereq]), bring: text(f[L.bring]),
      icon: text(f[L.icon]), x: f[L.x], y: f[L.y], alt: text(f[L.alt]), webLink: text(f[L.webLink]),
      photos: photos(f[L.photos]), hostPhoto: photos(f[L.hostPhoto]), videos: clips(f[L.photos]), appVideos: clips(f[L.appPhotos]), studioVideos: clips(f[L.studioPhotos]),
      videoLinks: long(f[L.videoLinks]), appVideoLinks: long(f[L.appVideoLinks]),
      appHost: text(f[L.appHost]), appHostPhoto: photos(f[L.appHostPhoto]), appPhotos: photos(f[L.appPhotos]),
      outcome: long(f[L.outcome]), bio: long(f[L.bio]), links: long(f[L.links]),
      appOutcome: long(f[L.appOutcome]), appBio: long(f[L.appBio]), appLinks: long(f[L.appLinks]).replace(/\n\n/g, '\n'), appAbout: long(f[L.appAbout]),
      studioName: list(f[L.studioName]).join(' + '), studioDesc: long(f[L.studioDesc]), studioFac: list(f[L.studioFac]).filter(function (v, i, a) { return a.indexOf(v) === i; }),
      studioPhotos: photos(f[L.studioPhotos]), studios: links(f[LIVE_LINKS.studio]), apps: links(f[LIVE_LINKS.app]),
      coHosts: long(f[L.coHosts]), coHostPhotos: photos(f[L.coHostPhotos]) });
  });
  return out;
}
/* ---------- Maker Awards nominations the team ticked "Show on website" ----------
   Only what the awards page shows: never the nominator (Nominated by, email, phone, Own project)
   or Team notes. */
var NOMS = { id: 'tblQGiVOpJ1EexxpN', show: 'fldJj4CUzOajXeSPT', name: 'fldWGUHmZ2QqWXom7', category: 'fldbLvHk17W9J5BK4', makers: 'fldSGOV6YuuAus3LU',
  desc: 'fldE8QhSfXExDzwYn', problem: 'flda37Brofe3l0I6c', open: 'fldXUllTHgrUQhy3i', source: 'fldDrwD1WbzQu2Fzc', link: 'fldGKQVtx86YguACa',
  stage: 'fld0U0p8biUUXDmKk', impact: 'fldNyQWzVDvoU1ISy', photos: 'fldbF1pKuMHAqnTIh', at: 'fld9b0pXBKaIM8Rb2' };
export async function shownNominationRows() {
  var N = NOMS, out = [];
  (await allRows(N.id)).forEach(function (x) {
    var f = x.fields || {};
    if (f[N.show] !== true) return;
    out.push({ rec: x.id, name: text(f[N.name]).trim(), category: text(f[N.category]), makers: long(f[N.makers]), desc: long(f[N.desc]), problem: long(f[N.problem]),
      open: text(f[N.open]), source: text(f[N.source]), link: text(f[N.link]), stage: text(f[N.stage]), impact: long(f[N.impact]),
      photos: photos(f[N.photos]), at: text(f[N.at]) });
  });
  return out;
}

/* ---------- The Festival line-up: stalls and headline artists (table "Festival line-up") ---------- */
var LINEUP = { id: 'tblLBGYnwVIkOScf1', name: 'fldZIhNRJP0m9G3cp', n: 'fld14vZS5EcSTD1Dk', status: 'fldPN3zjWDtjsdpLv', type: 'fldrooYZNcTWIftRw', category: 'fldWNbyMjH9pzTMui',
  genre: 'fld1DidqVfk9pDukQ', day: 'fldc8JTVr5ZzmlQiY', time: 'fldSgNAuTXn1xDJX7', order: 'fldr65TbZBbujNdb6', tagline: 'fldGp3E7wvjg9XMAr', about: 'fld8sA9u5wbFWrvNZ',
  photo: 'fldSDfE7Ag0GQXRM0', links: 'fldIYCO5VFFVjoJcH' };
export async function lineupRows() {
  var L = LINEUP, out = [];
  (await allRows(L.id)).forEach(function (x) {
    var f = x.fields || {}, n = +f[L.n];
    if (!(n >= 1)) return;
    out.push({ n: n, status: text(f[L.status]) || 'Draft', type: text(f[L.type]), name: text(f[L.name]).trim(), category: text(f[L.category]), genre: text(f[L.genre]).trim(),
      day: text(f[L.day]), time: text(f[L.time]).trim(), order: f[L.order] == null ? null : +f[L.order], tagline: text(f[L.tagline]).trim(), about: long(f[L.about]),
      photo: photos(f[L.photo]), links: text(f[L.links]) });
  });
  return out;
}

/* ---------- Role passes: free passes for the people the team selected ----------
   rolepasses.mjs decides who gets one; these read the tables and write the "Role passes" rows. */
var RP = { id: 'tblhmn2pxwDCpf51N', name: 'fldUXStnAYyc5eeSV', email: 'fldxDN814PVNymK1W', phone: 'fldUXNJUbhxgGscB0', role: 'fldFcDi4ktHJgSmba',
  status: 'fldyqbmrKw2R3gBsj', by: 'flduav8gERNtmwfHq', for: 'fldgzjgcF6nUcCL8p', talkDay: 'fldFG0awUVfa3QGsT', days: 'fldjRzxAMDVmvI4z9',
  pass: 'fldXENThgzHd9Vfsm', sent: 'fldvskgBKDFFtEn60', key: 'fldrReoFfaTQAisf7', exps: 'fldCtMDJyDvcRncp7', attend: 'fldCPuPPWmRNhuNVk' };
export var ROLES = { host: 'Studio Experiment host', space: 'Space host', speaker: 'Speaker', volunteer: 'Volunteer', nominee: 'Award nominee', stall: 'Stall holder', guest: 'Guest' };
/* a short tag for an email (in co-host photo file names): the same email always gives the same tag */
export function picTag(email) { return crypto.createHash('sha256').update(String(email || '').trim().toLowerCase()).digest('hex').slice(0, 8); }
/* the proposal's Co-hosts text → [{ name, email, phone, links, bio }]. A line with an email starts a
   co-host ("Name · email · phone"); "Links: …" and "About: …" lines belong to the one above.
   Takes a lookup's list too. The team may edit the text by hand: one co-host per line also works. */
var CO_HOSTS = 'fldksj59IF0Hjlave';
export function coHostsOf(v) {
  var out = [], cur = null, seen = {};
  function isPhone(x) { return /^[+\d][\d\s()-]{6,}$/.test(x); }
  (Array.isArray(v) ? v.map(String).join('\n\n') : String(v || '')).split(/\r?\n/).forEach(function (l) {
    l = l.trim(); if (!l) return;
    var m = /^links?\s*:\s*(.*)$/i.exec(l); if (m) { if (cur) cur.links = m[1].trim(); return; }
    m = /^about\s*:\s*(.*)$/i.exec(l); if (m) { if (cur) cur.bio = m[1].trim(); return; }
    var e = /[^\s@·,;<>|]+@[^\s@·,;<>|]+\.[^\s@·,;<>|]+/.exec(l); if (!e) { cur = null; return; }
    var parts = l.split(/\s*[·|,;]\s*/).map(function (x) { return x.trim(); }).filter(Boolean), email = e[0].toLowerCase();
    cur = { name: parts.filter(function (x) { return x.indexOf('@') < 0 && !isPhone(x); })[0] || '', email: email, phone: parts.filter(isPhone)[0] || '', links: '', bio: '' };
    if (!seen[email]) { seen[email] = 1; out.push(cur); }
  });
  return out;
}
var LIVE_LINKS = { app: 'fld6ZMajA68vEyqtK', studio: 'fldx48ZCpdTEKuW9V' }, SPK_APP = 'fldUD4DsdGuks7JZW';
var NOM_CONTACT = { own: 'fldcgN3NSIn3x5Dt3', name: 'fldAm54APMx5QNXIV', email: 'fldtgty16PSMRRiwU', phone: 'fldaKeBg5fg2qG6l4' };
function byId(rows) { var o = {}; rows.forEach(function (x) { o[x.id] = x.fields || {}; }); return o; }
function links(v) { return Array.isArray(v) ? v.filter(function (x) { return typeof x === 'string'; }) : []; }
/* Everything in one go, so a table that can't be read stops the whole sync (nobody loses a pass
   because of a hiccup). → { people: [{ key, role, name, email, phone, for, talkDay, exps }],
   rows: the Role passes rows, nOf: Live residencies record → its number } */
export async function rolePassData() {
  var L = T.live, P = T.speakers, V = FORM_TABLES.volunteer, SP = FORM_TABLES.speak, N = NOMS, C = NOM_CONTACT, people = [], nOf = {};
  var live = await allRows(L.id), apps = byId(await allRows(A.id)), spaces = byId(await allRows(S.id));
  live.forEach(function (x) {
    var f = x.fields || {}; if (+f[L.n] >= 1) nOf[x.id] = +f[L.n];
    if (text(f[L.status]) !== 'Live') return;
    var what = text(f[L.name]).trim();
    links(f[LIVE_LINKS.app]).forEach(function (r) { var a = apps[r]; if (!a) return;
      people.push({ key: 'host/' + x.id + '/' + r, role: ROLES.host, name: text(a[A.name]).trim(), email: text(a[A.email]).trim(), phone: text(a[A.phone]), for: what, exps: [x.id] });
      /* the co-hosts named on the proposal: a host pass each, like the person who sent it */
      coHostsOf(a[CO_HOSTS]).forEach(function (c) {
        people.push({ key: 'cohost/' + x.id + '/' + r + '/' + c.email, role: ROLES.host, name: c.name, email: c.email, phone: c.phone, for: what, exps: [x.id] }); }); });
    links(f[LIVE_LINKS.studio]).forEach(function (r) { var s = spaces[r]; if (!s || text(s[S.status]) === WITHDRAWN) return;
      people.push({ key: 'space/' + x.id + '/' + r, role: ROLES.space, name: text(s[S.contact]).trim(), email: text(s[S.email]).trim(), phone: text(s[S.phone]),
        for: (text(s[S.name]).trim() ? text(s[S.name]).trim() + ', for ' : '') + what, exps: [x.id] }); });
  });
  var spk = byId(await allRows(SP.id));
  (await allRows(P.id)).forEach(function (x) {
    var f = x.fields || {}; if (text(f[P.status]) !== 'Live') return;
    links(f[SPK_APP]).forEach(function (r) { var a = spk[r]; if (!a) return;
      people.push({ key: 'speaker/' + x.id + '/' + r, role: ROLES.speaker, name: text(a[SP.cols.name]).trim(), email: text(a[SP.cols.email]).trim(), phone: text(a[SP.cols.phone]),
        for: text(f[P.title]).trim() || list(f[P.topicApp])[0] || text(a[SP.cols.topic]).trim(), talkDay: text(f[P.day]) }); });
  });
  (await allRows(N.id)).forEach(function (x) {
    var f = x.fields || {}; if (f[N.show] !== true) return;
    var mine = /^yes/i.test(text(f[C.own])), cols = FORM_TABLES.nominate.cols;
    people.push({ key: 'nominee/' + x.id, role: ROLES.nominee, for: text(f[N.name]).trim(),
      name: text(f[mine ? cols.by : C.name]).trim(), email: text(f[mine ? cols.email : C.email]).trim(), phone: text(f[mine ? cols.phone : C.phone]) });
  });
  (await allRows(V.id)).forEach(function (x) {
    var f = x.fields || {}; if (text(f[V.status]) !== 'Confirmed') return;
    people.push({ key: 'volunteer/' + x.id, role: ROLES.volunteer, for: '', name: text(f[V.cols.name]).trim(), email: text(f[V.cols.email]).trim(), phone: text(f[V.cols.phone]) });
  });
  /* Maker Market stalls that are Paid (or that the team marked Paid for free): the contact person
     and their helper, for the stall's days */
  (await allRows(MKT.id)).forEach(function (x) {
    var s = stallOf(x); if (s.status !== STALL_STATUS.paid && s.status !== STALL_STATUS.free) return;
    var what = s.stallName || 'Maker Market stall';
    people.push({ key: 'stall/' + x.id, role: ROLES.stall, name: s.name, email: s.email, phone: s.phone, for: what, stallDays: s.days });
    if (s.helperEmail && s.helperEmail !== s.email)
      people.push({ key: 'stallhelp/' + x.id, role: ROLES.stall, name: s.helperName, email: s.helperEmail, phone: s.helperPhone, for: 'Helper at ' + what, stallDays: s.days });
  });
  var rows = (await allRows(RP.id)).map(function (x) {
    var f = x.fields || {};
    return { rec: x.id, key: text(f[RP.key]).trim(), role: text(f[RP.role]), status: text(f[RP.status]), name: text(f[RP.name]).trim(), email: text(f[RP.email]).trim(),
      phone: text(f[RP.phone]), for: text(f[RP.for]), talkDay: text(f[RP.talkDay]), days: text(f[RP.days]), pass: text(f[RP.pass]), sent: text(f[RP.sent]), exps: links(f[RP.exps]), attend: links(f[RP.attend]) };
  });
  return { people: people, rows: rows, nOf: nOf };
}
/* rows: [{ rec? , ...the same names as rolePassData's rows }]; rec set = change that row, none = a new row. Returns the new rows' ids, in order. */
var RP_COL = { key: RP.key, role: RP.role, status: RP.status, name: RP.name, email: RP.email, phone: RP.phone, for: RP.for, talkDay: RP.talkDay, days: RP.days, pass: RP.pass, sent: RP.sent, exps: RP.exps, attend: RP.attend, by: RP.by };
async function sendRows(method, recs, table) {
  var out = [];
  for (var i = 0; i < recs.length; i += 10) {
    var r = await airFetch('https://api.airtable.com/v0/' + (process.env.AIRTABLE_BASE_ID || BASE) + '/' + (table || RP.id), {
      method: method, headers: { Authorization: 'Bearer ' + process.env.AIRTABLE_TOKEN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ typecast: true, returnFieldsByFieldId: true, records: recs.slice(i, i + 10) }) });
    if (!r.ok) { var e = await r.json().catch(function () { return {}; }); throw new Error('Airtable ' + r.status + ' ' + String((e.error && (e.error.type || e.error)) || '').slice(0, 60)); }
    out = out.concat((await r.json()).records.map(function (x) { return x.id; }));
  }
  return out;
}
function rpFields(o) { var f = {}; Object.keys(o).forEach(function (k) { if (RP_COL[k]) f[RP_COL[k]] = o[k] === '' ? null : o[k]; }); return f; }
export async function writeRolePassRows(creates, updates) {
  var ids = creates.length ? await sendRows('POST', creates.map(function (o) { return { fields: rpFields(o) }; })) : [];
  if (updates.length) await sendRows('PATCH', updates.map(function (o) { return { id: o.rec, fields: rpFields(o) }; }));
  return ids;
}

/* ---------- Maker Market stalls: pay links, payments, and the stall on The Festival page ----------
   stalls.mjs decides what to do; these read and write the rows. */
var MKT = { id: 'tblOj5E0vJRt6Vfax', ref: 'fldC12kXgJhi2PE6g', status: 'fldqOUpUUUpw0R2ms', name: 'fldmE8CE5qIIWYHu1', email: 'fldERjipdiBbraVZ7', phone: 'fldfpUuuINsxYfQBh',
  stallName: 'fldkpkRYpk92vAAu4', links: 'fldaK9ZtANZvCzBTW', logo: 'fldNhUZsWPok56RES', category: 'fldkf2B4KeojLFFFr', products: 'fldjWGwlj8QOZFMfv', shots: 'fldg5yZxZEDJ9nuHz',
  days: 'fldtvgnNT5OlOYBhZ', fee: 'fldYbtqi1p5aYmJcH', sent: 'fldkXGu299nZKAGxK', paidAt: 'fldlnaCcPB2sSpqRJ', payId: 'fldiwQ6QLyEjUwRhy', amount: 'fldHdhdKUyfSssyKY',
  lineup: 'fld8ZufmawdKgFpHu', helperName: 'fldObO2LWFReuSZgW', helperEmail: 'fldrtPkMLHpv55F5H', helperPhone: 'fldvfyfJ6l3GOnVCK' };
export var STALL_STATUS = { approved: 'Approved', paid: 'Paid', free: 'Approved-Free' };
function stallOf(x) {
  var f = x.fields || {}, M = MKT;
  return { rec: x.id, ref: text(f[M.ref]).trim(), status: text(f[M.status]), name: text(f[M.name]).trim(), email: text(f[M.email]).trim().toLowerCase(), phone: text(f[M.phone]),
    stallName: text(f[M.stallName]).trim(), links: text(f[M.links]), category: text(f[M.category]), products: long(f[M.products]), days: text(f[M.days]),
    fee: f[M.fee] == null ? null : +f[M.fee], sent: text(f[M.sent]), paidAt: text(f[M.paidAt]), payId: text(f[M.payId]), lineup: list(f[M.lineup]),
    logo: photos(f[M.logo]), shots: photos(f[M.shots]),
    helperName: text(f[M.helperName]).trim(), helperEmail: text(f[M.helperEmail]).trim().toLowerCase(), helperPhone: text(f[M.helperPhone]) };
}
export async function stallRows() { return (await allRows(MKT.id)).map(stallOf); }
export async function stallByRef(ref) {
  if (!/^MKT-[0-9A-F]{8}$/.test(ref || '')) return null;
  return (await stallRows()).filter(function (s) { return s.ref === ref; })[0] || null;
}
/* the pay link went out: the fee asked for, and when */
export async function markStallSent(rec, fee, at) {
  var f = {}; f[MKT.fee] = fee; f[MKT.sent] = at;
  await sendRows('PATCH', [{ id: rec, fields: f }], MKT.id);
}
/* paid: the row turns Paid (with the payment) and the stall is listed on The Festival page,
   live, with its name, kind, days, what it sells, links, logo and photos (Airtable copies the
   pictures across). Once only: a stall already linked to a line-up row isn't listed again. */
export async function markStallPaid(s, pay) {
  var f = {}; f[MKT.status] = STALL_STATUS.paid; f[MKT.paidAt] = pay.at; f[MKT.payId] = pay.id; f[MKT.amount] = pay.amount;
  await listStall(s, f);
}
/* a free stall (Status "Approved-Free"): listed the same way; the Status stays, nothing is paid */
export async function markStallFree(s) { await listStall(s, {}); }
async function listStall(s, f) {
  if (!s.lineup.length) {
    var L = LINEUP, g = {};
    g[L.name] = s.stallName || s.name; g[L.type] = 'Stall'; g[L.status] = 'Live'; g[L.category] = s.category || 'Other';
    g[L.day] = s.days || 'Both days'; g[L.about] = s.products || null; g[L.links] = s.links || null;
    g[L.photo] = s.logo.concat(s.shots).map(function (p) { return { url: p.url }; });
    f[MKT.lineup] = await sendRows('POST', [{ fields: g }], L.id);
  }
  await sendRows('PATCH', [{ id: s.rec, fields: f }], MKT.id);
}

/* the rows of "People of the Festival", in the order they were added */
export async function peopleRows() {
  var P = T.people;
  return (await allRows(P.id)).map(function (x) {
    var f = x.fields || {};
    return { rec: x.id, added: Date.parse(x.createdTime) || 0, show: f[P.show] === true, order: f[P.order] == null ? null : +f[P.order],
      name: text(f[P.name]).trim(), title: text(f[P.title]).trim(), role: text(f[P.role]).trim(), link: text(f[P.link]).trim(), photo: photos(f[P.photo]) };
  }).sort(function (a, b) { return a.added - b.added; });
}
/* the rows of "Live Partners", in the order of the rows in its Grid view (dragged by the team). orgApp / siteApp: looked up from the linked Partner enquiry */
export async function partnerRows() {
  var P = T.partners;
  return (await allRows(P.id, P.view)).map(function (x) {
    var f = x.fields || {};
    return { rec: x.id, show: f[P.show] === true,
      name: text(f[P.name]).trim() || list(f[P.orgApp])[0] || '', link: text(f[P.link]).trim() || list(f[P.siteApp])[0] || '',
      category: text(f[P.category]), light: photos(f[P.light]), dark: photos(f[P.dark]) };
  });
}
/* the rows of "Coupons" (lib/coupons.mjs), oldest first */
export async function couponRows() {
  var C = T.coupons;
  return (await allRows(C.id)).map(function (x) {
    var f = x.fields || {};
    return { rec: x.id, added: Date.parse(x.createdTime) || 0, code: text(f[C.code]).trim(), label: text(f[C.label]).trim(), pct: f[C.pct] == null ? null : +f[C.pct],
      active: f[C.active] === true, limit: f[C.limit] >= 1 ? Math.floor(+f[C.limit]) : 0, usedOn: text(f[C.usedOn]).trim(), times: f[C.times] == null ? null : +f[C.times] };
  }).sort(function (a, b) { return a.added - b.added; });
}
/* fills in "Times used" (and "Used on orders" for codes with a Use limit): [{ rec, times, refs? }] */
export async function markCouponsUsed(list) {
  if (list.length) await sendRows('PATCH', list.map(function (x) { var f = {}; f[T.coupons.times] = x.times; if (x.refs != null) f[T.coupons.usedOn] = x.refs; return { id: x.rec, fields: f }; }), T.coupons.id);
}
export async function liveSpeakerRows() {
  var P = T.speakers, out = [];
  (await allRows(P.id)).forEach(function (x) {
    var f = x.fields || {}, n = +f[P.n];
    if (!(n >= 1)) return;
    out.push({ rec: x.id, n: n, status: text(f[P.status]) || 'Draft', order: f[P.order] == null ? null : +f[P.order],
      name: text(f[P.name]).trim() || list(f[P.nameApp])[0] || '', role: text(f[P.role]).trim(), org: text(f[P.org]).trim() || list(f[P.orgApp])[0] || '',
      title: text(f[P.title]).trim() || list(f[P.topicApp])[0] || '', talk: long(f[P.talk]) || long(f[P.whyApp]),
      bio: long(f[P.bio]) || long(f[P.bioApp]), links: (text(f[P.links]) || long(f[P.linksApp])).replace(/\n\n/g, '\n'),
      photo: photos(f[P.photo]).concat(photos(f[P.photoApp])), day: text(f[P.day]), time: text(f[P.time]).trim() });
  });
  return out;
}

/* ---------- Feedback (lib/feedback.mjs): one row per rating ---------- */
var FB = { id: 'tbl7EFZ4iq9L5gvBE', action: 'fld2bmyEaP8neAE0l', rating: 'fldFT9kHBrfkPvcHE', liked: 'fld7cbS6BDL1pj42Z', improve: 'fldZ7db4IT3s11ddz',
  sentAs: 'fld8Ni6VvjLbxQd8u', name: 'flddxBh4sZT5C1k5o', email: 'fldJ43w2F6o47zcUk', ref: 'fldVTEqAaCraGCDhY', date: 'fldJn9p7turP1yL7X' };
export async function pushFeedback(r) {
  var f = {};
  f[FB.action] = r.action; f[FB.rating] = r.rating; f[FB.date] = r.date; f[FB.sentAs] = r.named ? 'With name' : 'Anonymous';
  if (r.liked) f[FB.liked] = r.liked;
  if (r.improve) f[FB.improve] = r.improve;
  if (r.named) { f[FB.name] = r.name || null; f[FB.email] = r.email || null; f[FB.ref] = r.ref || null; }
  return (await sendRows('POST', [{ fields: f }], FB.id))[0];
}
