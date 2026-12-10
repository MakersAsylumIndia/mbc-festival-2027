/* Step 2 of paying: Razorpay hands the browser a payment id and a signature.
   We check the signature with our secret key (so it can't be faked), then mark
   the order paid and send back what the confirmation page shows. */
import { fbFor } from '../lib/feedback.mjs';
import { json, hmac, sameSig } from '../lib/core.mjs';
import { finalize, getJSON } from '../lib/store.mjs';
import { keys, getPayment, collect } from '../lib/razorpay.mjs';
import { limited } from '../lib/limit.mjs';

export default async function (req, context) {
  if (req.method !== 'POST') return json(405, { message: 'Use POST.' });
  var k = keys();
  if (!k) return json(503, { ok: false, message: 'Payments aren\'t set up yet.' });
  var lim = await limited('verify-payment', req, context); if (lim) return lim;

  var b;
  try { b = await req.json(); } catch (e) { return json(400, { ok: false, message: 'Missing payment details.' }); }
  var orderId = String(b.razorpay_order_id || ''), paymentId = String(b.razorpay_payment_id || ''), sig = String(b.razorpay_signature || '');
  if (!orderId || !paymentId || !sig) return json(400, { ok: false, message: 'Missing payment details.' });

  if (!sameSig(hmac(k.secret, orderId + '|' + paymentId), sig)) {
    return json(400, { ok: false, message: 'We couldn\'t confirm this payment.' });
  }
  /* The signature proves the bank approved the payment, not that the money was collected.
     Tickets are issued only once it's collected ("captured"). The Razorpay account doesn't
     collect by itself, so we collect it here (only our own order, only its exact amount).
     If that fails, the 10-minute background job tries again. */
  var pay = null;
  for (var i = 0; i < 4; i++) {
    if (i) await new Promise(function (ok) { setTimeout(ok, globalThis.__MBC_PAY_WAIT != null ? globalThis.__MBC_PAY_WAIT : 1500); });
    try { pay = await getPayment(k, paymentId); }
    catch (e) { console.error('Payment lookup failed for ' + paymentId); return json(503, { ok: false, message: 'We couldn’t reach Razorpay just now.' }); }
    if (pay.order_id !== orderId) return json(400, { ok: false, message: 'We couldn’t confirm this payment.' });
    if (pay.status === 'authorized') {
      try { pay = await collect(k, pay, await getJSON('pending/' + orderId)); }
      catch (e) { console.error('Collecting payment failed for ' + paymentId); }
    }
    if (pay.status !== 'authorized') break;
  }
  if (pay.status === 'authorized') return json(202, { ok: false, waiting: true, message: 'Your bank approved the payment; Razorpay is still collecting it.' });
  if (pay.status !== 'captured') return json(402, { ok: false, message: 'This payment didn’t go through (' + pay.status + '). You haven’t been charged for a ticket.' });

  var r = await finalize(orderId, paymentId, 'browser', { amount: pay.amount, currency: pay.currency, fee: pay.fee });
  if (!r.ok) return json(404, { ok: false, message: r.message });
  /* Razorpay's webhook is confirming the same payment right now: ask the browser to check again in a moment */
  if (r.busy) return json(202, { ok: false, waiting: true, busy: true, message: 'Your payment is being confirmed.' });
  return json(200, { ok: true, ref: r.record.ref, summary: r.summary, fb: fbFor(r.summary) });
}
