/* Step 1 of paying: the tickets page sends the order, we price it ourselves,
   check seats, beds and coupons, and ask Razorpay to open a payment. */
import { json, price, newRef, emailKey, phoneKey } from '../lib/core.mjs';
import { findCoupon } from '../lib/coupons.mjs';
import { getJSON, setJSON, sold, finalize, loadResidencies } from '../lib/store.mjs';
import { keys, createOrder } from '../lib/razorpay.mjs';
import { limited } from '../lib/limit.mjs';
import { fbFor } from '../lib/feedback.mjs';

export default async function (req, context) {
  if (req.method !== 'POST') return json(405, { message: 'Use POST.' });
  var k = keys();
  if (!k) return json(503, { message: 'Payments aren\'t set up yet. Please try again later.' });
  var lim = await limited('create-order', req, context); if (lim) return lim;

  var input;
  try { input = await req.json(); } catch (e) { return json(400, { message: 'That order didn\'t come through. Please try again.' }); }

  /* a residency added in Airtable a moment ago: make sure this copy of the function knows it */
  await loadResidencies(Math.max.apply(null, [0].concat((Array.isArray(input && input.residents) ? input.residents : []).map(function (r) { return Math.max(parseInt(r && r.experiment, 10) || 0, parseInt(r && r.experiment2, 10) || 0); }))));
  /* the coupon code, if any: from the Airtable table "Coupons" */
  var cp = input && input.coupon ? await findCoupon(input.coupon) : null;
  if (cp && cp.used) return json(409, { message: 'The coupon ' + cp.code + (cp.limit > 1 ? ' has been used as many times as it can be.' : ' has already been used.') + ' Remove it to continue, or use another code.' });
  var p = price(input, await sold(), null, cp);
  if (p.errors) return json(422, { message: p.errors[0], errors: p.errors });
  /* a Use limit counts people: one per Resident Pass */
  if (p.coupon && cp.limit && p.residents.length > cp.left) return json(409, { message: 'The coupon ' + cp.code + ' can cover ' + cp.left + ' more ' + (cp.left > 1 ? 'people' : 'person') + ', and this order has ' + p.residents.length + ' Resident Passes. Order fewer, or remove the coupon to continue.' });

  /* nobody can hold two passes: check emails and phones already on a paid order */
  var holders = p.residents.concat(p.dayPasses);
  for (var i = 0; i < holders.length; i++) {
    var ks = [emailKey(holders[i].email), phoneKey(holders[i].phone)];
    for (var j = 0; j < ks.length; j++) {
      if (ks[j] && await getJSON('contact/' + ks[j])) {
        return json(409, { message: holders[i].name + ' already has an MBC 2027 pass (' + (ks[j][0] === 'e' ? 'same email' : 'same phone number') + '). Log in to see it, or use different details.' });
      }
    }
  }

  var ref = newRef();
  var rec = Object.assign({ ref: ref, status: 'pending', createdAt: new Date().toISOString(), test: k.test }, p);

  /* a 100% coupon: nothing to pay, so confirm straight away */
  if (p.total <= 0) {
    var fid = 'free_' + ref;
    await setJSON('pending/' + fid, Object.assign(rec, { orderId: fid }));
    await setJSON('ref/' + ref, { orderId: fid });
    var f = await finalize(fid, 'none', 'free');
    return json(200, { free: true, ref: ref, summary: f.summary, fb: fbFor(f.summary) });
  }

  var order;
  try {
    order = await createOrder(k, p.total, ref, { ref: ref, buyer: p.buyer.name.slice(0, 200), email: p.buyer.email.slice(0, 200) });
  } catch (e) {
    return json(502, { message: 'Razorpay couldn\'t start the payment. Please try again in a minute.' });
  }
  rec.orderId = order.id;
  await setJSON('pending/' + order.id, rec);
  await setJSON('ref/' + ref, { orderId: order.id });
  await setJSON('watch/' + Date.now() + '/' + order.id, 1);   /* reconcile.mjs checks it with Razorpay if nobody confirms it */

  return json(200, { orderId: order.id, amount: order.amount, currency: 'INR', keyId: k.id, ref: ref, total: p.total, test: k.test });
}
