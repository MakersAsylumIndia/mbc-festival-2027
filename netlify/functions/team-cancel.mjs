/* Orders page, admins only (Netlify env MBC_ADMIN): cancel a whole order, or some of the
   people on it, and refund them.
   POST { ref }                                   → the order, each person on it with what they
                                                    cost, what Razorpay has (paid, its fee,
                                                    refunded so far) and the policy numbers
   POST { ref, confirm: true, passes: [pass ids],
          refund, reason }                        → refund `refund` rupees through Razorpay (0 =
                                                    no refund), then cancel those passes. Cancelling
                                                    everyone left cancels the order. Without
                                                    `passes`, everyone left is cancelled.
   The refund policy: what those people cost, less their share of Razorpay's fee (the fee is
   split by value, so across all cancellations it is taken off once), until refundsUntil; ₹0
   after it. The admin can change the amount; it can't be more than is left to refund. */
import { json, TICKETS, personValues } from '../lib/core.mjs';
import { readSession } from '../lib/passes.mjs';
import { orderByRef, voidOrder, voidPasses, takeLock, dropLock, getJSON } from '../lib/store.mjs';
import { keys, getPayment, refund as refundPayment } from '../lib/razorpay.mjs';
import { isAdmin, nowMs } from '../lib/checkin.mjs';
import { label } from '../lib/notify.mjs';
import { limited } from '../lib/limit.mjs';

function rupees(paise) { return Math.round(+paise || 0) / 100; }
function r2(n) { return Math.round(n * 100) / 100; }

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

  /* what Razorpay has: paid, its fee, already refunded, and whether it was collected */
  var k = keys(), pay = null;
  if (!free) {
    if (!k) return json(503, { ok: false, message: 'Razorpay keys aren\'t set in Netlify.' });
    try { pay = await getPayment(k, rec.paymentId); }
    catch (e) { return json(503, { ok: false, message: 'We couldn\'t reach Razorpay just now. Try again in a minute.' }); }
  }
  var paid = free ? 0 : rupees(pay.amount), fee = free ? 0 : rupees(pay.fee), back = free ? 0 : rupees(pay.amount_refunded);
  /* a payment the bank approved but nobody collected can't be refunded (Razorpay releases it by itself) */
  var held = !free && pay.status === 'authorized';
  var left = held ? 0 : Math.max(0, r2(paid - back));
  var today = new Date(nowMs() + 5.5 * 3600e3).toISOString().slice(0, 10), inTime = today <= TICKETS.refundsUntil;
  var base = rec.total > 0 ? rec.total : 0;

  var vals = personValues(rec), passes = [];
  for (var i = 0; i < vals.length; i++) {
    var v = vals[i], p = v.pass ? await getJSON('pass/' + v.pass) : null;
    var share = base ? r2(fee * v.value / base) : 0;
    passes.push({ id: v.pass, kind: v.kind, name: v.name, adult: v.adult, label: p ? label(p) : v.kind,
      value: v.value, fee: share, refund: inTime ? Math.max(0, r2(v.value - share)) : 0,
      cancelled: v.cancelled || (rec.status === 'cancelled' ? rec.cancelled.at : null) });
  }
  var about = { ref: rec.ref, buyer: rec.buyer.name, email: rec.buyer.email, phone: rec.buyer.phone, total: rec.total, discount: rec.discount || 0,
    coupon: rec.coupon ? rec.coupon.code : '', paid: paid, fee: fee, refunded: back, left: left, held: held,
    refundsUntil: TICKETS.refundsUntil, inTime: inTime, free: free, test: !!rec.test, passes: passes, flags: rec.flags || [],
    history: (rec.partCancels || []).map(function (c) { return { at: c.at, names: c.names, reason: c.reason, by: c.by, refund: c.refund ? c.refund.amount : 0 }; }),
    cancelled: rec.status === 'cancelled' ? { at: rec.cancelled.at, reason: rec.cancelled.reason, by: rec.cancelled.by || '', refund: rec.cancelled.refund ? rec.cancelled.refund.amount : 0 } : null };
  if (!b.confirm) return json(200, Object.assign({ ok: true }, about));
  if (about.cancelled) return json(409, Object.assign({ ok: false, message: 'This order is already cancelled.' }, about));

  /* who to cancel: the chosen passes still working (all of them if none were named) */
  var live = passes.filter(function (x) { return !x.cancelled && x.id; });
  var want = Array.isArray(b.passes) ? b.passes.map(String) : live.map(function (x) { return x.id; });
  var pick = live.filter(function (x) { return want.indexOf(x.id) >= 0; });
  if (!pick.length) return json(422, Object.assign({ ok: false, message: 'Choose at least one pass that still works.' }, about));
  var rest = live.filter(function (x) { return pick.indexOf(x) < 0; });
  if (rest.some(function (x) { return x.kind === 'child' || (x.kind === 'resident' && !x.adult); }) && !rest.some(function (x) { return x.kind === 'resident' && x.adult; }))
    return json(422, Object.assign({ ok: false, message: 'Children and under-18 residents can\'t stay on an order without an adult resident. Cancel them too, or keep an adult.' }, about));
  var whole = !rest.length;

  var amount = Math.round((+b.refund || 0) * 100);
  if (!(amount >= 0) || amount > Math.round(left * 100)) return json(422, Object.assign({ ok: false, message: held ? 'This payment was never collected, so there\'s nothing to refund: use ₹0.' : 'The refund can be from ₹0 to ₹' + left + '.' }, about));
  var reason = String(b.reason || '').trim().slice(0, 200) || 'cancelled by the team';

  /* one cancellation at a time per order, so a double tap can't refund twice */
  var lock = await takeLock('cancel/' + orderId, 120e3, 300);
  if (!lock) return json(409, { ok: false, message: 'Someone is cancelling this order right now.' });
  try {
    var refund = null;
    if (amount > 0) {
      try {
        var rf = await refundPayment(k, rec.paymentId, amount, { ref: rec.ref, reason: reason.slice(0, 100), by: s.email, passes: pick.map(function (x) { return x.id; }).join(' ').slice(0, 250) });
        refund = { id: rf.id, amount: amount / 100 };
      } catch (e) {
        return json(502, { ok: false, message: 'Razorpay didn\'t make the refund: ' + String(e.message).slice(0, 160) + ' Nothing was cancelled.' });
      }
    }
    var info = { reason: reason, by: s.email, refund: refund };
    var v2 = whole ? await voidOrder(orderId, info) : await voidPasses(orderId, pick.map(function (x) { return x.id; }), info);
    if (!v2.ok) return json(503, { ok: false, refund: refund, message: (refund ? 'The refund of ₹' + refund.amount + ' was sent, but ' : '') + 'the passes couldn\'t be cancelled yet. Try again in a minute with a refund of ₹0.' });
    return json(200, { ok: true, cancelled: pick.length, whole: whole, refund: refund, ref: rec.ref });
  } finally {
    await dropLock(lock);
  }
}
