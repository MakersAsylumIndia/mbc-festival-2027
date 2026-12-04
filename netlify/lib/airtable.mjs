/* Copies a paid order into the Airtable base "MBC Festival 2027".
   Needs one Netlify environment variable: AIRTABLE_TOKEN (a personal access token
   with data.records:read + data.records:write on that base). AIRTABLE_BASE_ID is
   optional; it defaults to the base below.

   Columns are addressed by their Airtable field ID, so renaming a column in
   Airtable is safe. Deleting a column, or changing its type, is not.
   Rows are "upserted" (matched on Ref / Email), so if the browser and Razorpay's
   webhook both report the same payment, nothing is written twice. */
import { TICKETS } from './core.mjs';

var BASE = 'appluoInSWbZ7x3uS';
var T = {
  orders:    { id: 'tblf9FMuBJCEz8GBc', ref: 'fld6jDWhPfyD2ipFg', status: 'fldGshaBrhYxgJpZ2', name: 'fldzJRCJLBX2WI4N0', email: 'fld80ycazshUXczvY', phone: 'fldr6ygmZPVSnZUHp',
               pincode: 'fldTpNmDysqBQuBrD', city: 'fldTZxxQJFKhRBRjG', district: 'fldggYNTXYNHIkTD2', state: 'flddt6JAhLG0nw22d', country: 'fldGaNDW3vXmrx4Ya', org: 'fldrDsM0S3u1roPCP',
               subtotal: 'fldsbMNUhD4iqVYIZ', discount: 'fldiCmVlYViWQlzti', coupon: 'fld8KsPebAfnb6AB6', total: 'fldsU5LtPXEYZlezk', items: 'fldyhVLCtuZ8pwmJA', paidAt: 'fld8T2P7o4A2Hxlbu',
               rzpOrder: 'fldeDldr5L6sFpded', rzpPay: 'fldu244hIKH73l82c', via: 'fld7m1JC7Pjtr2xMw', test: 'fldRK4148mnkQ76yW', updates: 'fldXkIjqfVtwKNCjS' },
  residents: { id: 'tblWU1a68c8wWp82Q', name: 'fldl8LY8BRK7l7AWt', order: 'flddo1y0veAXumLG9', dob: 'fldeskWHt5kRcRh3J', email: 'fldDrL2qLS1hIEy9V', phone: 'fld5kdqU9i2VrJ4kl',
               pincode: 'fldaGznbuV3BS7iti', city: 'fldfzLkTZMThV6ZGV', district: 'fldxfAQaNnFnKzwlw', state: 'fldxMb831HVFfRLDT', country: 'fldDPpXjJl2TlYuuc',
               exp: 'fldfC2ExZ61nNDzSo', meal: 'fld3f0byWZJ123sG7', stay: 'fldpXggub2FDdDV1S', test: 'fldLQl02AaNzJotQu' },
  children:  { id: 'tblytutbQKIa8qDcb', name: 'fldYqkjGkoG6BsEe0', order: 'fldtxt4nzq2t3yJDj', dob: 'fldvBhM7pLGmwVRBv', meal: 'fld1rJ9ZYnaIcu3l4', stay: 'fldOUcvUrS8XUgw0O', test: 'fldidhbWBK0C95cfn' },
  dayPasses: { id: 'tblHQ4dRMJ5HI8J2Q', name: 'fldmvnqmI1NLLEFLT', order: 'fldt9zXzfr9PaaoUP', day: 'fldfVVq174T4Fze0J', email: 'fldA9PAxRz7u5a4Lj', phone: 'fldZDkkmmLuC0JUnh', test: 'fldRqsr2QTxLMzgaS' }
};

export function configured() { return !!process.env.AIRTABLE_TOKEN; }

/* PATCH with performUpsert: creates the row, or updates the one that matches */
async function upsert(table, mergeOn, rows) {
  var out = [];
  for (var i = 0; i < rows.length; i += 10) {          /* Airtable takes 10 rows per call */
    var r = await fetch('https://api.airtable.com/v0/' + (process.env.AIRTABLE_BASE_ID || BASE) + '/' + table, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer ' + process.env.AIRTABLE_TOKEN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ performUpsert: { fieldsToMergeOn: mergeOn }, typecast: true, returnFieldsByFieldId: true,
        records: rows.slice(i, i + 10).map(function (f) { return { fields: f }; }) })
    });
    if (!r.ok) throw new Error('Airtable ' + r.status + ': ' + (await r.text()).slice(0, 300));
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
  o[O.ref] = rec.ref; o[O.status] = 'Paid';
  o[O.name] = b.name; o[O.email] = b.email; o[O.phone] = b.phone;
  o[O.pincode] = b.pincode || ''; o[O.city] = b.city || ''; o[O.district] = b.district || ''; o[O.state] = b.state || ''; o[O.country] = b.country || ''; o[O.org] = b.org || '';
  o[O.subtotal] = rec.subtotal; o[O.discount] = rec.discount || 0; o[O.coupon] = rec.coupon ? rec.coupon.code : ''; o[O.total] = rec.total;
  o[O.items] = rec.lines.map(function (l) { return l.qty + ' × ' + l.label + ' @ ₹' + l.each + (l.names && l.names.length ? ': ' + l.names.join(', ') : ''); }).join('\n');
  o[O.paidAt] = rec.paidAt; o[O.rzpOrder] = rec.orderId || ''; o[O.rzpPay] = rec.paymentId || ''; o[O.via] = rec.confirmedBy || '';
  o[O.test] = test; o[O.updates] = !!rec.updates;
  var orderId = (await upsert(O.id, [O.ref], [o]))[0].id;

  var link = [orderId];
  if (rec.residents.length) await upsert(R.id, [R.email], rec.residents.map(function (p) {
    var f = {}, e = exps[p.experiment - 1];
    f[R.name] = p.name; f[R.order] = link; f[R.dob] = p.dob; f[R.email] = p.email; f[R.phone] = p.phone;
    f[R.pincode] = p.pincode || ''; f[R.city] = p.city || ''; f[R.district] = p.district || ''; f[R.state] = p.state || ''; f[R.country] = p.country || '';
    f[R.exp] = e ? e.name + ' · ' + e.theme : null; f[R.meal] = !!p.meal; f[R.stay] = !!p.stay; f[R.test] = test;
    return f;
  }));
  if (rec.children.length) await upsert(C.id, [C.name, C.dob], rec.children.map(function (k) {
    var f = {}; f[C.name] = k.name; f[C.order] = link; f[C.dob] = k.dob; f[C.meal] = !!k.meal; f[C.stay] = !!k.stay; f[C.test] = test; return f;
  }));
  if (rec.dayPasses.length) await upsert(D.id, [D.email], rec.dayPasses.map(function (d) {
    var f = {}; f[D.name] = d.name; f[D.order] = link; f[D.day] = days[d.day] || d.day; f[D.email] = d.email; f[D.phone] = d.phone; f[D.test] = test; return f;
  }));
  return orderId;
}
