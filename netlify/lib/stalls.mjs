/* Maker Market stalls, after the form (market.html):
   1. The team sets the row in "Maker Market applications" to Approved.
   2. The background job (functions/stalls.mjs, every 10 minutes) emails the contact person a
      pay link (stall.html), signed with MBC_SECRET so only they have it, and notes the fee and
      the time in the row (Fee, Pay link sent).
   3. They pay on stall.html (Razorpay). The fee is the price per day in tickets-config.js
      (stall.perDay) times the days in the row, worked out again when they press Pay.
   4. Once the money is collected (stall-pay.mjs straight away, else Razorpay's webhook, else
      this background job), the row turns Paid, the stall goes on The Festival page (a Live row
      in Festival line-up) and they get a receipt.
   A free stall: the team sets the row to Approved-Free instead. No pay link; the background job
   lists it on The Festival page (within 10 minutes) and emails them that it's free and listed.
   Its owner and helper get free passes like a paid stall (rolepasses.mjs).
   An order waiting for payment is kept in Netlify Blobs as stallorder/<Razorpay order id>. */
import { TICKETS, hmac, sameSig, paysFor } from './core.mjs';
import { getJSON, setJSON, listKeys, takeLock, dropLock, queueAlert } from './store.mjs';
import { keys, getPayment, collect, orderPayments } from './razorpay.mjs';
import { secret, siteUrl } from './passes.mjs';
import { stallRows, stallByRef, markStallSent, markStallPaid, markStallFree, STALL_STATUS } from './airtable.mjs';
import { sendStallPayEmail, sendStallPaidEmail, sendStallFreeEmail, mailReady } from './notify.mjs';

export function stallFee(days) { return TICKETS.stall.perDay * (days === 'Both days' ? 2 : 1); }

/* the pay link: only someone with the email has it */
export function payToken(ref) { return hmac(secret(), 'stall-pay|' + ref).slice(0, 32); }
export function goodToken(ref, t) { return !!secret() && !!ref && sameSig(payToken(ref), String(t || '')); }
export function payLink(ref) { return siteUrl() + '/stall.html?ref=' + encodeURIComponent(ref) + '&t=' + payToken(ref); }

/* where a stall stands, for the pay page */
export function stage(s) { return s.status === STALL_STATUS.paid ? 'paid' : s.status === STALL_STATUS.free ? 'free' : s.status === STALL_STATUS.approved ? 'due' : 'closed'; }

/* Finish one stall order once Razorpay has the money: collect it if the bank only approved it,
   then mark the row Paid and list the stall (once). paymentId '' = look for any payment made
   against the order. → { ok, ref } or { ok: false, waiting / busy / unknown / failed }. */
export async function finishStall(orderId, paymentId, via) {
  var key = 'stallorder/' + orderId, o = await getJSON(key);
  if (!o) return { ok: false, unknown: true };
  if (o.done) return { ok: true, already: true, ref: o.ref };
  var k = keys(); if (!k) return { ok: false, busy: true };
  var l = await takeLock('stalllock/' + orderId, 60e3); if (!l) return { ok: false, busy: true };
  try {
    o = await getJSON(key); if (o.done) return { ok: true, already: true, ref: o.ref };
    var pay;
    if (paymentId) pay = await getPayment(k, paymentId);
    else {
      var items = await orderPayments(k, orderId);
      pay = items.filter(function (p) { return p.status === 'captured'; })[0] || items.filter(function (p) { return p.status === 'authorized'; })[0];
      if (!pay) return { ok: false, none: true };
    }
    if (pay.order_id !== orderId) return { ok: false, failed: 'not this order' };
    if (pay.status === 'authorized') pay = await collect(k, pay, { orderId: orderId, total: o.total });
    if (pay.status === 'authorized') return { ok: false, waiting: true };
    if (pay.status !== 'captured' || !paysFor(pay, o.total)) return { ok: false, failed: pay.status };

    var s = await stallByRef(o.ref), at = new Date().toISOString();
    if (!s) {
      await queueAlert('MBC stall ' + o.ref + ': paid, but its row is gone', 'Razorpay payment ' + pay.id + ' (₹' + o.total + ') is for stall ' + o.ref + ', but there is no row with that Stall ID in Maker Market applications any more. Add the row back, or refund the payment in Razorpay.');
      await setJSON(key, Object.assign({}, o, { done: true, payId: pay.id, paidAt: at, via: via, orphan: true }));
      return { ok: true, ref: o.ref };
    }
    if (s.status === STALL_STATUS.paid && s.payId && s.payId !== pay.id) {
      /* paid twice (two tabs, say): keep the first; the team refunds this one */
      await queueAlert('MBC stall ' + o.ref + ': paid twice', 'Stall ' + o.ref + ' (' + s.stallName + ') was already paid (payment ' + s.payId + '). A second payment came in: ' + pay.id + ' (₹' + o.total + '). Refund the second one in Razorpay.');
      await setJSON(key, Object.assign({}, o, { done: true, payId: pay.id, paidAt: at, via: via, twice: true }));
      return { ok: true, ref: o.ref };
    }
    await markStallPaid(s, { at: at, id: pay.id, amount: pay.amount / 100 });
    await setJSON(key, Object.assign({}, o, { done: true, payId: pay.id, paidAt: at, via: via }));
    if (mailReady() && s.email) { try { await sendStallPaidEmail(s.email, s.name.split(' ')[0] || 'there', s, pay.amount / 100, pay.id); } catch (e) { console.error('Stall receipt failed for ' + o.ref); } }
    return { ok: true, ref: o.ref };
  } finally { await dropLock(l); }
}

/* the background job: pay links for newly approved stalls, and payments nobody confirmed
   (the buyer closed the tab and the webhook didn't arrive). more(): time left? */
export async function syncStalls(more) {
  var done = { links: 0, paid: 0, waiting: 0, free: 0 }, now = new Date().toISOString();
  var rows = await stallRows();
  for (var i = 0; i < rows.length && more(); i++) {
    var s = rows[i];
    if (s.status === STALL_STATUS.free && /^MKT-/.test(s.ref)) {   /* free: list it (once), tell them (once) */
      if (!s.lineup.length) { await markStallFree(s); done.free++; }
      if (s.email && mailReady() && !(await getJSON('stallfree/' + s.ref))) {
        await sendStallFreeEmail(s.email, s.name.split(' ')[0] || 'there', s);
        await setJSON('stallfree/' + s.ref, { at: now });
      }
      continue;
    }
    if (s.status !== STALL_STATUS.approved || s.sent || !s.email || !/^MKT-/.test(s.ref)) continue;
    var fee = stallFee(s.days), was = await getJSON('stallsent/' + s.ref);
    if (!was) {                                   /* an email that went out but wasn't noted in Airtable isn't sent again */
      if (!mailReady()) break;
      await sendStallPayEmail(s.email, s.name.split(' ')[0] || 'there', s, fee, payLink(s.ref));
      await setJSON('stallsent/' + s.ref, { at: now, fee: fee });
    }
    await markStallSent(s.rec, was ? was.fee : fee, was ? was.at : now); done.links++;
  }
  var ks = await listKeys('stallorder/');
  for (var j = 0; j < ks.length && more(); j++) {
    var o = await getJSON(ks[j]);
    if (!o || o.done || Date.now() - Date.parse(o.at) > 4 * 864e5) continue;   /* Razorpay refunds an uncollected payment within days */
    var r = await finishStall(o.orderId, '', 'background');
    if (r.ok) done.paid++; else if (r.waiting) done.waiting++;
  }
  return done;
}
