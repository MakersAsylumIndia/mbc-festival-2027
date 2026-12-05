/* Backup confirmation straight from Razorpay, in case the buyer closes the tab
   right after paying. Set it up in Razorpay: Account & Settings > Webhooks >
   Add new webhook, URL https://<your site>/.netlify/functions/razorpay-webhook,
   events "payment.captured" and "order.paid", and a secret you also save in
   Netlify as RAZORPAY_WEBHOOK_SECRET. */
import { json, hmac, sameSig } from '../lib/core.mjs';
import { finalize } from '../lib/store.mjs';

export default async function (req) {
  if (req.method !== 'POST') return json(405, { message: 'Use POST.' });
  var secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) return json(503, { message: 'Webhook secret not set.' });

  var raw = await req.text();
  if (!sameSig(hmac(secret, raw), req.headers.get('x-razorpay-signature'))) return json(400, { message: 'Bad signature.' });

  var ev; try { ev = JSON.parse(raw); } catch (e) { return json(400, { message: 'Bad body.' }); }
  if (ev.event !== 'payment.captured' && ev.event !== 'order.paid') return json(200, { ignored: ev.event });

  var pay = ev.payload && ev.payload.payment && ev.payload.payment.entity;
  var orderId = (pay && pay.order_id) || (ev.payload && ev.payload.order && ev.payload.order.entity && ev.payload.order.entity.id);
  if (!orderId) return json(200, { ignored: 'no order id' });

  var r = await finalize(orderId, pay ? pay.id : '', 'webhook');
  /* 200 even if we don't know the order, so Razorpay doesn't keep retrying payments made elsewhere.
     But if it's ours and Airtable didn't take it, answer 503: Razorpay retries for about a day,
     and each retry tries Airtable again (otherwise the buyer would never get their emails). */
  if (r.ok && r.record && r.record.airtable && r.record.airtable.done === false) return json(503, { ok: true, airtable: 'retry' });
  return json(200, { ok: r.ok });
}
