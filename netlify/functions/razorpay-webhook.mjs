/* Straight from Razorpay: payments (in case the buyer closes the tab right after paying)
   and refunds. Set it up in Razorpay: Account & Settings > Webhooks > Add new webhook,
   URL https://<your site>/.netlify/functions/razorpay-webhook, events "payment.captured",
   "order.paid", "refund.created" and "refund.processed", and a secret you also save in
   Netlify as RAZORPAY_WEBHOOK_SECRET.

   A refund of the whole order (everything except Razorpay's fee, or more) cancels it: its
   passes stop working at the venue and its beds and seats go back on sale. A smaller
   refund (say, just a meal pass) leaves the passes working and emails the admins. */
import { json, hmac, sameSig } from '../lib/core.mjs';
import { finalize, getJSON, setJSON, voidOrder, queueAlert } from '../lib/store.mjs';
import { keys, getPayment } from '../lib/razorpay.mjs';
import { finishStall } from '../lib/stalls.mjs';

/* one log line per call (Netlify > Logs > Functions > razorpay-webhook): the event and the
   answer only, never names, emails or payment details. 200 = done; 400 bad signature =
   the secret in Razorpay doesn't match RAZORPAY_WEBHOOK_SECRET; 503 = Razorpay will retry. */
export default async function (req) {
  var info = { event: '' }, res = await handle(req, info);
  console.log('webhook ' + (info.event || '-') + ': ' + res.status + (info.note ? ' ' + info.note : ''));
  return res;
}

async function handle(req, info) {
  if (req.method !== 'POST') return json(405, { message: 'Use POST.' });
  var secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) { info.note = 'no secret set'; return json(503, { message: 'Webhook secret not set.' }); }

  var raw = await req.text();
  if (!sameSig(hmac(secret, raw), req.headers.get('x-razorpay-signature'))) { info.note = 'bad signature'; return json(400, { message: 'Bad signature.' }); }

  var ev; try { ev = JSON.parse(raw); } catch (e) { return json(400, { message: 'Bad body.' }); }
  info.event = String(ev.event || '').slice(0, 40);
  var P = ev.payload || {}, pay = P.payment && P.payment.entity;

  if (ev.event === 'refund.created' || ev.event === 'refund.processed') return refunded(P, pay);
  if (ev.event !== 'payment.captured' && ev.event !== 'order.paid') return json(200, { ignored: ev.event });

  var orderId = (pay && pay.order_id) || (P.order && P.order.entity && P.order.entity.id);
  if (!orderId) return json(200, { ignored: 'no order id' });

  /* a Maker Market stall fee (lib/stalls.mjs), not a ticket */
  if (await getJSON('stallorder/' + orderId)) {
    var st = await finishStall(orderId, pay ? pay.id : '', 'webhook');
    return json(st.ok || st.failed ? 200 : 503, { ok: st.ok });
  }
  var r = await finalize(orderId, pay ? pay.id : '', 'webhook', pay ? { amount: pay.amount, currency: pay.currency, fee: pay.fee } : null);
  /* 200 even if we don't know the order, so Razorpay doesn't keep retrying payments made elsewhere.
     But if it's ours and isn't finished (the browser is confirming it this moment, or Airtable
     didn't take it), answer 503: Razorpay retries for about a day, and each retry finishes it. */
  if (r.ok && r.busy) return json(503, { ok: true, busy: true });
  if (r.ok && r.record && r.record.airtable && r.record.airtable.done === false) return json(503, { ok: true, airtable: 'retry' });
  return json(200, { ok: r.ok });
}

async function refunded(P, pay) {
  var rf = P.refund && P.refund.entity;
  if (!pay && rf && rf.payment_id && keys()) {
    try { pay = await getPayment(keys(), rf.payment_id); } catch (e) { return json(503, { ok: false, message: 'Payment lookup failed.' }); }
  }
  if (!pay || !pay.order_id) return json(200, { ignored: 'no order id' });
  var rec = await getJSON('paid/' + pay.order_id);
  if (!rec) return json(200, { ignored: 'not one of our paid orders' });
  if (rec.status === 'cancelled') return json(200, { ok: true, already: true });
  /* a refund the team made on the Orders page (it carries who made it): that page has
     already cancelled the right passes, which may be only some of them */
  if (rf && rf.notes && rf.notes.by && rf.notes.ref === rec.ref) return json(200, { ok: true, ours: true });

  var back = +pay.amount_refunded || 0, whole = (+pay.amount || 0) - (+pay.fee || 0);
  if (back >= whole) {
    var v = await voidOrder(pay.order_id, { reason: 'refunded in Razorpay', by: 'Razorpay', refund: { amount: back / 100, id: rf ? rf.id : '' } });
    if (v.busy) return json(503, { ok: false, busy: true });
    return json(200, { ok: v.ok, cancelled: true });
  }
  /* a part refund: the passes keep working; tell the admins once per refund */
  var seen = 'refund-seen/' + (rf ? rf.id : pay.id + '-' + back);
  if (!(await getJSON(seen))) {
    await queueAlert('MBC order ' + rec.ref + ': part refund', 'Razorpay refunded ₹' + (back / 100) + ' of ₹' + (pay.amount / 100) + ' on order ' + rec.ref + ' (' + rec.buyer.name + ').\n' +
      'That isn\'t the whole order, so its passes still work. If the whole order should be cancelled, open the Orders page (orders.html) and cancel it with a refund of ₹0.');
    await setJSON(seen, { at: new Date().toISOString() });
  }
  return json(200, { ok: true, partial: true });
}
