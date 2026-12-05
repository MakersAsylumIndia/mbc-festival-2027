/* Talks to Razorpay's Orders API. The keys come only from Netlify's environment settings. */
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
