/* Step 2 of paying: Razorpay hands the browser a payment id and a signature.
   We check the signature with our secret key (so it can't be faked), then mark
   the order paid and send back what the confirmation page shows. */
import { json, hmac, sameSig } from '../lib/core.mjs';
import { finalize } from '../lib/store.mjs';
import { keys } from '../lib/razorpay.mjs';

export default async function (req) {
  if (req.method !== 'POST') return json(405, { message: 'Use POST.' });
  var k = keys();
  if (!k) return json(503, { ok: false, message: 'Payments aren\'t set up yet.' });

  var b;
  try { b = await req.json(); } catch (e) { return json(400, { ok: false, message: 'Missing payment details.' }); }
  var orderId = String(b.razorpay_order_id || ''), paymentId = String(b.razorpay_payment_id || ''), sig = String(b.razorpay_signature || '');
  if (!orderId || !paymentId || !sig) return json(400, { ok: false, message: 'Missing payment details.' });

  if (!sameSig(hmac(k.secret, orderId + '|' + paymentId), sig)) {
    return json(400, { ok: false, message: 'We couldn\'t confirm this payment.' });
  }
  var r = await finalize(orderId, paymentId, 'browser');
  if (!r.ok) return json(404, { ok: false, message: r.message });
  return json(200, { ok: true, ref: r.record.ref, summary: r.summary });
}
