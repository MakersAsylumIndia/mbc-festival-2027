/* Team app, admins only (Netlify env MBC_ADMIN): cancel a whole order and refund it.
   POST { ref }                                  → what the order is, what was paid, and the
                                                   refund the policy suggests (what was paid,
                                                   less Razorpay's fee, until refundsUntil)
   POST { ref, confirm: true, refund, reason }   → refund `refund` rupees through Razorpay
                                                   (0 = no refund, e.g. already refunded in
                                                   Razorpay), then cancel the order: its passes
                                                   stop working and its beds and seats go back
                                                   on sale. */
import { json, TICKETS } from '../lib/core.mjs';
import { readSession } from '../lib/passes.mjs';
import { orderByRef, voidOrder, passIds, takeLock, dropLock, getJSON } from '../lib/store.mjs';
import { keys, getPayment, refund as refundPayment } from '../lib/razorpay.mjs';
import { isAdmin, nowMs } from '../lib/checkin.mjs';
import { label } from '../lib/notify.mjs';
import { limited } from '../lib/limit.mjs';

function rupees(paise) { return Math.round(+paise || 0) / 100; }

export default async function (req) {
  if (req.method !== 'POST') return json(405, { message: 'Use POST.' });
  var s = await readSession(req);
  if (!s) return json(401, { ok: false, message: 'Log in again.' });
  if (!s.team || !isAdmin(s.email)) return json(403, { ok: false, message: 'Only an admin can cancel orders.' });
  var lim = await limited('team-cancel', req, null, s.email); if (lim) return lim;
  var b; try { b = await req.json(); } catch (e) { b = {}; }

  var found = await orderByRef(b.ref);
  if (!found) return json(404, { ok: false, message: 'No paid order with that reference. It looks like MBC-7K2QF.' });
  var rec = found.rec, orderId = found.orderId;
  var free = !rec.paymentId || rec.paymentId === 'none' || !(rec.total > 0);

  /* what Razorpay has: paid, its fee, already refunded */
  var k = keys(), pay = null;
  if (!free) {
    if (!k) return json(503, { ok: false, message: 'Razorpay keys aren\'t set in Netlify.' });
    try { pay = await getPayment(k, rec.paymentId); }
    catch (e) { return json(503, { ok: false, message: 'We couldn\'t reach Razorpay just now. Try again in a minute.' }); }
  }
  var paid = free ? 0 : rupees(pay.amount), fee = free ? 0 : rupees(pay.fee), back = free ? 0 : rupees(pay.amount_refunded);
  var left = Math.max(0, Math.round((paid - back) * 100) / 100);
  var today = new Date(nowMs() + 5.5 * 3600e3).toISOString().slice(0, 10), inTime = today <= TICKETS.refundsUntil;
  var suggest = inTime ? Math.max(0, Math.round((paid - fee - back) * 100) / 100) : 0;

  var ids = passIds(rec), passes = [];
  for (var i = 0; i < ids.length; i++) { var p = await getJSON('pass/' + ids[i]); if (p) passes.push({ id: p.id, name: p.name, label: label(p) }); }
  var about = { ref: rec.ref, buyer: rec.buyer.name, total: rec.total, paid: paid, fee: fee, refunded: back, left: left, suggest: suggest,
    refundsUntil: TICKETS.refundsUntil, inTime: inTime, free: free, test: !!rec.test, passes: passes,
    cancelled: rec.status === 'cancelled' ? { at: rec.cancelled.at, reason: rec.cancelled.reason, by: rec.cancelled.by || '' } : null };
  if (!b.confirm) return json(200, Object.assign({ ok: true }, about));
  if (about.cancelled) return json(409, Object.assign({ ok: false, message: 'This order is already cancelled.' }, about));

  var amount = Math.round((+b.refund || 0) * 100);
  if (!(amount >= 0) || amount > Math.round(left * 100)) return json(422, Object.assign({ ok: false, message: 'The refund can be from ₹0 to ₹' + left + '.' }, about));
  var reason = String(b.reason || '').trim().slice(0, 200) || 'cancelled by the team';

  /* one cancellation at a time per order, so a double tap can't refund twice */
  var lock = await takeLock('cancel/' + orderId, 120e3, 300);
  if (!lock) return json(409, { ok: false, message: 'Someone is cancelling this order right now.' });
  try {
    var refund = null;
    if (amount > 0) {
      try {
        var rf = await refundPayment(k, rec.paymentId, amount, { ref: rec.ref, reason: reason.slice(0, 100), by: s.email });
        refund = { id: rf.id, amount: amount / 100 };
      } catch (e) {
        return json(502, { ok: false, message: 'Razorpay didn\'t make the refund: ' + String(e.message).slice(0, 160) + ' Nothing was cancelled.' });
      }
    }
    var v = await voidOrder(orderId, { reason: reason, by: s.email, refund: refund });
    if (!v.ok) return json(503, { ok: false, refund: refund, message: (refund ? 'The refund of ₹' + refund.amount + ' was sent, but ' : '') + 'the passes couldn\'t be cancelled yet. Try again in a minute with a refund of ₹0.' });
    return json(200, { ok: true, cancelled: true, refund: refund, ref: rec.ref, passes: passes.length });
  } finally {
    await dropLock(lock);
  }
}
