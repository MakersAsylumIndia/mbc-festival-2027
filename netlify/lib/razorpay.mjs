/* Talks to Razorpay's Orders API. The keys come only from Netlify's environment settings. */
import { paysFor } from './core.mjs';
export function keys() {
  var id = process.env.RAZORPAY_KEY_ID, secret = process.env.RAZORPAY_KEY_SECRET;
  return id && secret ? { id: id, secret: secret, test: id.indexOf('rzp_test_') === 0 } : null;
}

/* amount in rupees; Razorpay works in paise */
export async function createOrder(k, rupees, ref, notes) {
  var r = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + Buffer.from(k.id + ':' + k.secret).toString('base64') },
    body: JSON.stringify({ amount: Math.round(rupees * 100), currency: 'INR', receipt: ref, notes: notes || {} })
  });
  var d = await r.json().catch(function () { return {}; });
  if (!r.ok || !d.id) throw new Error((d.error && d.error.description) || 'Razorpay didn\'t accept the order.');
  return d;
}

/* Look up a payment, to see whether the money has actually been collected ("captured")
   or only approved by the bank and held ("authorized"). */
export async function getPayment(k, paymentId) {
  var r = await fetch('https://api.razorpay.com/v1/payments/' + encodeURIComponent(paymentId), {
    headers: { Authorization: 'Basic ' + Buffer.from(k.id + ':' + k.secret).toString('base64') }
  });
  var d = await r.json().catch(function () { return {}; });
  if (!r.ok || !d.id) throw new Error((d.error && d.error.description) || 'Razorpay didn\'t answer.');
  return d;
}

/* Collect ("capture") a payment the bank approved. The Razorpay account isn't set to collect
   by itself, so the website does it, but only for one of our own orders and only for exactly
   the amount the order was created for (plus Razorpay's convenience fee, if the buyer paid it) (anything else is left alone: Razorpay refunds an
   uncollected payment by itself after a few days). Returns the payment as it is afterwards. */
export async function collect(k, pay, pending) {
  if (!pay || pay.status !== 'authorized') return pay;
  if (!pending || pending.orderId !== pay.order_id || !paysFor(pay, pending.total)) return pay;
  var r = await fetch('https://api.razorpay.com/v1/payments/' + encodeURIComponent(pay.id) + '/capture', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + Buffer.from(k.id + ':' + k.secret).toString('base64') },
    body: JSON.stringify({ amount: pay.amount, currency: 'INR' })
  });
  var d = await r.json().catch(function () { return {}; });
  if (r.ok && d.id) return d;
  return getPayment(k, pay.id);   /* e.g. collected a moment ago by the webhook or the background job */
}

/* every payment made against one of our orders (used to find payments the browser and
   the webhook both missed) */
export async function orderPayments(k, orderId) {
  var r = await fetch('https://api.razorpay.com/v1/orders/' + encodeURIComponent(orderId) + '/payments', {
    headers: { Authorization: 'Basic ' + Buffer.from(k.id + ':' + k.secret).toString('base64') }
  });
  var d = await r.json().catch(function () { return {}; });
  if (!r.ok) throw new Error((d.error && d.error.description) || 'Razorpay didn\'t answer.');
  return d.items || [];
}

/* refund part or all of a captured payment; paise is the amount in paise */
export async function refund(k, paymentId, paise, notes) {
  var r = await fetch('https://api.razorpay.com/v1/payments/' + encodeURIComponent(paymentId) + '/refund', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + Buffer.from(k.id + ':' + k.secret).toString('base64') },
    body: JSON.stringify({ amount: paise, speed: 'normal', notes: notes || {} })
  });
  var d = await r.json().catch(function () { return {}; });
  if (!r.ok || !d.id) throw new Error((d.error && d.error.description) || 'Razorpay didn\'t accept the refund.');
  return d;
}
